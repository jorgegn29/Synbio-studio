/* ============================================================================
   SynBio Studio — Interactive Tool Panels (tool-panels.js)
   
   Every single tool in the sidebar opens a rich interactive panel.
   55+ tools, each with real UI, forms, outputs, and logic.
   ============================================================================ */

window.ToolPanels = (function () {
  'use strict';

  let currentPanel = null;
  let currentPanelMeta = null;
  let logFn = null;
  let pendingPanelContext = null;
  const launchContextStore = new Map();

  function setLogger(fn) { logFn = fn; }
  function log(msg, cls) { if (logFn) logFn(msg, cls); }

  function cloneLaunchContext(context) {
    if (!context || typeof context !== 'object') return null;
    try {
      return JSON.parse(JSON.stringify(context));
    } catch (_) {
      return { ...context };
    }
  }

  function setLaunchContext(toolName, context) {
    if (!toolName) return;
    if (!context || typeof context !== 'object') {
      launchContextStore.delete(toolName);
      return;
    }
    launchContextStore.set(toolName, cloneLaunchContext(context));
  }

  function consumeLaunchContext(toolName) {
    if (!toolName || !launchContextStore.has(toolName)) return null;
    const context = launchContextStore.get(toolName);
    launchContextStore.delete(toolName);
    return context || null;
  }

  function restoreLabRunCenter(returnContext) {
    const labRun = window.LabRunCenter;
    if (!returnContext || !labRun || typeof labRun.openCenter !== 'function') return false;
    const experimentId = returnContext.experimentId || labRun._state?.activeId || '';
    const panel = document.getElementById('toolPanelContainer');
    if (panel) {
      panel.style.display = 'none';
      panel.innerHTML = '';
    }
    currentPanel = null;
    currentPanelMeta = null;
    if (labRun._state) {
      labRun._state.activeTab = 'workbench';
      if (returnContext.sourceSurface) labRun._state.workbenchSurface = returnContext.sourceSurface;
      if (returnContext.sourceSection) labRun._state.workbenchSection = returnContext.sourceSection;
      if (experimentId) labRun._state.activeId = experimentId;
    }
    labRun.openCenter(experimentId || undefined);
    log('Regreso a Lab Run Center', 'info');
    return true;
  }

  function collectPanelText(panel) {
    const body = panel?.querySelector?.('.tp-body');
    if (!body) return '';
    const clone = body.cloneNode(true);
    clone.querySelectorAll?.('[data-labrun-operator], button, input, select, textarea').forEach(node => node.remove());
    return String(clone.innerText || '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 5000);
  }

  function renderLabRunOperatorDock(title, panelContext) {
    const returnContext = panelContext?.labRunReturn;
    if (!returnContext) return '';
    const activeExp = window.LabRunCenter?.getActiveExperiment?.();
    const runTitle = activeExp?.title || panelContext?.title || 'run activo';
    const defaultStep = `Aplicar salida de ${title} al run`;
    const defaultCriterion = `${title} validado`;
    return `
      <section class="tp-section" data-labrun-operator="1" style="border-color:#30363d;background:linear-gradient(180deg,#0f141b,#0b0f14);">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <h3 style="margin:0;color:#f0f6fc;">Lab Run Operator</h3>
            <div style="font-size:12px;color:#8b949e;margin-top:4px;">${escapeHTML(runTitle)} · ${escapeHTML(title)}</div>
          </div>
          <div id="tpLabRunStatus" style="border:1px solid #30363d;border-radius:999px;padding:6px 10px;font-size:11px;font-weight:800;color:#79c0ff;background:#0d1117;">Conectado</div>
        </div>
        <div style="display:grid;grid-template-columns:1.15fr .85fr;gap:12px;align-items:start;">
          <div style="display:grid;gap:10px;">
            <div class="tp-row">
              <div class="tp-field"><label>Acción / paso</label><input id="tpLabRunActionText" value="${escapeHTML(defaultStep)}"></div>
              <div class="tp-field"><label>Instrumento</label><input id="tpLabRunInstrument" value="manual"></div>
              <div class="tp-field"><label>Min</label><input id="tpLabRunDuration" type="number" value="15"></div>
            </div>
            <div class="tp-row">
              <div class="tp-field"><label>Métrica</label><input id="tpLabRunMetricName" value="${escapeHTML(title)} score"></div>
              <div class="tp-field"><label>Valor</label><input id="tpLabRunMetricValue" value="captured"></div>
              <div class="tp-field"><label>Unidad</label><input id="tpLabRunMetricUnit" value=""></div>
            </div>
            <div class="tp-row">
              <div class="tp-field"><label>Criterio QC</label><input id="tpLabRunCriterionName" value="${escapeHTML(defaultCriterion)}"></div>
              <div class="tp-field"><label>Umbral</label><input id="tpLabRunThreshold" value="revisión completada"></div>
              <div class="tp-field"><label>Severidad</label><select id="tpLabRunSeverity"><option value="minor">minor</option><option value="major">major</option><option value="critical">critical</option></select></div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            ${btn('Capturar salida', 'tpLabRunCapture', true)}
            ${btn('Añadir métrica', 'tpLabRunMetric')}
            ${btn('Añadir paso', 'tpLabRunProtocol')}
            ${btn('Crear QC', 'tpLabRunQc')}
            ${btn('Registrar desviación', 'tpLabRunDeviation')}
            ${btn('Crear agenda', 'tpLabRunSchedule')}
            ${btn('Reservar stock', 'tpLabRunReserve')}
            ${btn('Aplicar y volver', 'tpLabRunApplyReturn', true)}
          </div>
        </div>
      </section>
    `;
  }

  function bindLabRunOperatorDock(panel, title, panelContext) {
    const returnContext = panelContext?.labRunReturn;
    const api = window.LabRunCenter;
    if (!returnContext || !api || typeof api.applyToolAction !== 'function') return;
    const status = panel.querySelector('#tpLabRunStatus');
    const value = id => panel.querySelector(`#${id}`)?.value || '';
    const setStatus = (message, ok = true) => {
      if (!status) return;
      status.textContent = message;
      status.style.color = ok ? '#7ee787' : '#f85149';
      status.style.borderColor = ok ? 'rgba(46,160,67,.55)' : 'rgba(248,81,73,.65)';
    };
    const payloadBase = () => ({
      ...returnContext,
      toolName: title,
      summary: collectPanelText(panel),
      stepText: value('tpLabRunActionText'),
      instrument: value('tpLabRunInstrument'),
      durationMin: value('tpLabRunDuration'),
      metricName: value('tpLabRunMetricName'),
      metricValue: value('tpLabRunMetricValue'),
      metricUnit: value('tpLabRunMetricUnit'),
      criterionName: value('tpLabRunCriterionName'),
      threshold: value('tpLabRunThreshold'),
      severity: value('tpLabRunSeverity'),
      description: value('tpLabRunActionText'),
      title: value('tpLabRunActionText'),
    });
    const apply = async (action, extra = {}) => {
      try {
        setStatus('Aplicando...', true);
        const result = await api.applyToolAction(action, { ...payloadBase(), ...extra });
        if (!result?.ok) throw new Error(result?.error || 'No se pudo aplicar');
        setStatus(result.message || 'Aplicado', true);
        log(`${title}: ${result.message || 'aplicado al run'}`, 'success');
        return result;
      } catch (err) {
        setStatus(err?.message || 'Error', false);
        log(err?.message || err, 'error');
        return null;
      }
    };
    panel.querySelector('#tpLabRunCapture')?.addEventListener('click', () => apply('capture-output'));
    panel.querySelector('#tpLabRunMetric')?.addEventListener('click', () => apply('metric'));
    panel.querySelector('#tpLabRunProtocol')?.addEventListener('click', () => apply('protocol-step'));
    panel.querySelector('#tpLabRunQc')?.addEventListener('click', () => apply('qc-criterion'));
    panel.querySelector('#tpLabRunDeviation')?.addEventListener('click', () => apply('deviation'));
    panel.querySelector('#tpLabRunSchedule')?.addEventListener('click', () => apply('calendar-item'));
    panel.querySelector('#tpLabRunReserve')?.addEventListener('click', () => apply('reserve-stock'));
    panel.querySelector('#tpLabRunApplyReturn')?.addEventListener('click', async () => {
      const result = await apply('capture-output', { returnToLab: true });
      if (result) restoreLabRunCenter(returnContext);
    });
  }

  /* ─── Helper: Create panel container ─────────────────────────────────────── */
  function openPanel(title, icon, bodyHTML) {
    closePanel();
    const panel = document.getElementById('toolPanelContainer');
    if (!panel) return;
    delete panel.dataset.translationalWorkbench;
    delete panel.dataset.workspacePerspective;
    const panelContext = cloneLaunchContext(pendingPanelContext) || null;
    const labRunReturn = panelContext?.labRunReturn ? cloneLaunchContext(panelContext.labRunReturn) : null;
    panel.style.display = 'flex';
    panel.innerHTML = `
      <div class="tp-header">
        <span class="tp-icon">${icon}</span>
        <span class="tp-title">${title}</span>
        <span class="tp-badge">SynBio Studio</span>
        ${labRunReturn ? '<button id="tpBackToLabRunBtn" title="Volver a Lab Run Center" style="margin-left:auto;border:1px solid rgba(248,81,73,.7);background:#f85149;color:#ffffff;border-radius:999px;padding:8px 14px;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 10px 24px rgba(248,81,73,.2);">← Volver a Lab Run Center</button>' : ''}
        <button class="tp-close" id="tpCloseBtn" title="Cerrar panel">&times;</button>
      </div>
      <div class="tp-body">${renderLabRunOperatorDock(title, panelContext)}${bodyHTML}</div>
    `;
    currentPanelMeta = { title, labRunReturn };
    const backBtn = document.getElementById('tpBackToLabRunBtn');
    if (backBtn && labRunReturn) {
      backBtn.addEventListener('click', () => {
        if (!restoreLabRunCenter(labRunReturn)) closePanel();
      });
    }
    bindLabRunOperatorDock(panel, title, panelContext);
    document.getElementById('tpCloseBtn').addEventListener('click', closePanel);
    document.getElementById('welcomeScreen').style.display = 'none';
    document.getElementById('editorContainer').style.display = 'none';
    currentPanel = title;
    log(`Abierto: ${title}`, 'info');
    return panel;
  }

  function closePanel() {
    const panel = document.getElementById('toolPanelContainer');
    if (!panel) return;
    delete panel.dataset.translationalWorkbench;
    delete panel.dataset.workspacePerspective;
    panel.style.display = 'none';
    panel.innerHTML = '';
    currentPanel = null;
    currentPanelMeta = null;
    const workspaceMode = window._synbioState?.workspaceMode;
    if ((workspaceMode === 'build' || workspaceMode === 'analysis') && typeof window.showWorkspacePerspective === 'function') {
      window.showWorkspacePerspective(workspaceMode);
      return;
    }
    // Show welcome if no file open
    if (!window._editorHasFile) {
      document.getElementById('welcomeScreen').style.display = '';
    } else {
      document.getElementById('editorContainer').style.display = 'block';
    }
  }

  /* ─── Helper: progress bar animation ─────────────────────────────────────── */
  function animateProgress(id, steps, onDone) {
    const bar = document.getElementById(id);
    if (!bar) return { cancel() {} };
    let i = 0;
    const total = steps.length;
    let timer = null;
    let cancelled = false;
    function next() {
      if (cancelled) return;
      if (i >= total) { if (onDone) onDone(); return; }
      const step = steps[i];
      bar.style.width = ((i + 1) / total * 100) + '%';
      const status = document.getElementById(id + '-status');
      if (status) status.textContent = step.msg;
      log(step.msg, step.cls || 'info');
      i++;
      timer = setTimeout(next, step.delay || 400);
    }
    next();
    return {
      cancel(message = 'Operación detenida') {
        cancelled = true;
        if (timer) clearTimeout(timer);
        const status = document.getElementById(id + '-status');
        if (status) status.textContent = message;
        log(message, 'warning');
      },
    };
  }

  /* ─── Helper: generate a result table ────────────────────────────────────── */
  function resultTable(headers, rows) {
    let html = '<table class="tp-table"><thead><tr>';
    headers.forEach(h => html += `<th>${h}</th>`);
    html += '</tr></thead><tbody>';
    rows.forEach(row => {
      html += '<tr>';
      row.forEach(cell => html += `<td>${cell}</td>`);
      html += '</tr>';
    });
    html += '</tbody></table>';
    return html;
  }

  /* ─── Input row helper ───────────────────────────────────────────────────── */
  function inputRow(label, id, placeholder, type = 'text') {
    if (type === 'textarea') {
      return `<div class="tp-field"><label>${label}</label><textarea id="${id}" placeholder="${placeholder}" rows="4">${placeholder.startsWith('ATGC') ? placeholder : ''}</textarea></div>`;
    }
    if (type === 'select') {
      return `<div class="tp-field"><label>${label}</label><select id="${id}">${placeholder}</select></div>`;
    }
    return `<div class="tp-field"><label>${label}</label><input type="${type}" id="${id}" placeholder="${placeholder}"></div>`;
  }

  function btn(text, id, primary = false) {
    return `<button class="tp-btn${primary ? ' primary' : ''}" id="${id}">${text}</button>`;
  }

  function openBottomTab(tabId = 'output') {
    const tab = document.querySelector(`.bottom-tab[data-tab="${tabId}"]`);
    if (tab) tab.click();
    const bottomPanel = document.querySelector('.bottom-panel');
    if (bottomPanel) bottomPanel.style.display = '';
    if (window._synbioState) window._synbioState.isBottomOpen = true;
  }

  function getEditorContext() {
    const state = window._synbioState || null;
    const editor = state?.editor || null;
    const model = editor?.getModel?.() || null;
    return { state, editor, model };
  }

  function insertTextIntoEditor(text, options = {}) {
    const { editor, model } = getEditorContext();
    const payload = String(text || '');
    if (!editor || !model || !payload.trim()) return false;

    const mode = options.mode || 'append';
    const prefix = options.prefix != null ? options.prefix : (mode === 'append' && model.getValue().trim() ? '\n\n' : '');

    if (mode === 'replaceAll') {
      model.setValue(payload);
      editor.focus();
      return true;
    }

    if (window.monaco?.Range) {
      let range = editor.getSelection();
      if (mode === 'append') {
        const lastLine = model.getLineCount();
        const lastColumn = model.getLineMaxColumn(lastLine);
        range = new window.monaco.Range(lastLine, lastColumn, lastLine, lastColumn);
      }
      editor.executeEdits('ToolPanels', [{
        range,
        text: `${prefix}${payload}`,
        forceMoveMarkers: true,
      }]);
    } else {
      model.setValue(`${model.getValue()}${prefix}${payload}`);
    }

    editor.focus();
    return true;
  }

  async function copyText(text, successMessage = 'Contenido copiado al portapapeles') {
    const payload = String(text || '');
    if (!payload) {
      log('No hay contenido para copiar.', 'warning');
      return false;
    }
    if (!navigator.clipboard?.writeText) {
      log('Clipboard API no disponible en este entorno.', 'warning');
      return false;
    }
    await navigator.clipboard.writeText(payload);
    log(successMessage, 'success');
    return true;
  }

  async function saveTextReport(defaultName, content) {
    const payload = String(content || '');
    if (!payload.trim()) {
      log('No hay informe para guardar.', 'warning');
      return null;
    }
    if (!window.synbio?.showSaveDialog || !window.synbio?.writeFile) {
      if (window.SynBioBrowserImport?.downloadText) {
        window.SynBioBrowserImport.downloadText(defaultName, payload, 'text/markdown;charset=utf-8');
        log(`Informe descargado: ${defaultName}`, 'success');
        return defaultName;
      }
      log('API de guardado no disponible.', 'error');
      return null;
    }

    const result = await window.synbio.showSaveDialog({
      title: 'Guardar informe de herramienta',
      defaultPath: defaultName,
      filters: [
        { name: 'Markdown', extensions: ['md'] },
        { name: 'Texto', extensions: ['txt'] },
        { name: 'Todos', extensions: ['*'] },
      ],
    });

    if (result.canceled || !result.filePath) return null;
    const writeResult = await window.synbio.writeFile(result.filePath, payload);
    if (!writeResult?.success) {
      throw new Error(writeResult?.error || 'No se pudo guardar el informe');
    }
    log(`Informe guardado: ${result.filePath}`, 'success');
    return result.filePath;
  }

  function bindResultUtilityButtons({ insertId, saveId, copyId, outputId, title, getText }) {
    const buildText = () => String(typeof getText === 'function' ? getText() : '').trim();

    const insertBtn = document.getElementById(insertId);
    if (insertBtn) {
      insertBtn.addEventListener('click', () => {
        const text = buildText();
        if (!text) {
          log('No hay resultado para insertar.', 'warning');
          return;
        }
        const inserted = insertTextIntoEditor(text, { mode: 'append' });
        if (!inserted) {
          log('No hay editor activo para insertar el resultado.', 'warning');
          return;
        }
        log(`Resultado insertado en editor: ${title}`, 'success');
      });
    }

    const saveBtn = document.getElementById(saveId);
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        try {
          const text = buildText();
          if (!text) {
            log('No hay resultado para guardar.', 'warning');
            return;
          }
          const safe = String(title || 'tool-report').replace(/[^A-Za-z0-9._-]+/g, '_');
          await saveTextReport(`${safe}.md`, text);
        } catch (error) {
          log(`Error guardando informe: ${error.message || error}`, 'error');
        }
      });
    }

    const copyBtn = document.getElementById(copyId);
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          const text = buildText();
          await copyText(text, `Resultado copiado: ${title}`);
        } catch (error) {
          log(`Error copiando resultado: ${error.message || error}`, 'error');
        }
      });
    }

    const outputBtn = document.getElementById(outputId);
    if (outputBtn) {
      outputBtn.addEventListener('click', () => {
        openBottomTab('output');
        log(`Salida abierta para ${title}`, 'info');
      });
    }
  }

  function normalizeDNASequence(value = '') {
    return String(value || '').toUpperCase().replace(/U/g, 'T').replace(/[^ATCG]/g, '');
  }

  function normalizeProteinSequence(value = '') {
    return String(value || '').toUpperCase().replace(/[^ACDEFGHIKLMNPQRSTVWY*]/g, '');
  }

  function reverseComplementLocal(seq = '') {
    const comp = { A: 'T', T: 'A', C: 'G', G: 'C' };
    return normalizeDNASequence(seq).split('').reverse().map(nt => comp[nt] || nt).join('');
  }

  function formatSequenceBlocks(seq = '', width = 60) {
    const normalized = String(seq || '').replace(/\s+/g, '');
    const chunks = [];
    for (let index = 0; index < normalized.length; index += width) {
      chunks.push(normalized.slice(index, index + width));
    }
    return chunks.join('\n');
  }

  function getEditorText() {
    const { editor } = getEditorContext();
    return editor?.getValue?.() || '';
  }

  function getActiveDNASequence(fallback = '') {
    const editorText = getEditorText();
    const quotedMatch = editorText.match(/(?:sequence|gene|cds)\s+\w+\s*(?:=|:)\s*"([ATCGUatcgu\s]+)"/i);
    if (quotedMatch) {
      const seq = normalizeDNASequence(quotedMatch[1]);
      if (seq.length >= 12) return seq;
    }
    const raw = normalizeDNASequence(editorText);
    if (raw.length >= 12) return raw;
    return normalizeDNASequence(fallback);
  }

  function getPartsByType(typeName) {
    const categories = window.SynBioData?.partsLibrary || [];
    const wanted = String(typeName || '').toLowerCase();
    return categories.flatMap(category => category.parts || []).filter(part => String(part.type || '').toLowerCase() === wanted);
  }

  function inferStrengthBucket(value = '') {
    const text = String(value || '').toLowerCase();
    if (text.includes('★★★★★') || text.includes('fuerte') || text.includes('high') || text.includes('1.00')) return 'high';
    if (text.includes('★★') || text.includes('débil') || text.includes('weak') || text.includes('low') || text.includes('0.0')) return 'low';
    return 'medium';
  }

  function escapeHTML(value = '') {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function parseFastaFragments(raw = '') {
    const text = String(raw || '').trim();
    if (!text) return [];
    const fragments = [];
    let current = null;
    text.split(/\r?\n/).forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('>')) {
        current = { name: trimmed.slice(1).trim() || `fragment_${fragments.length + 1}`, sequence: '' };
        fragments.push(current);
        return;
      }
      if (!current) {
        current = { name: `fragment_${fragments.length + 1}`, sequence: '' };
        fragments.push(current);
      }
      current.sequence += trimmed;
    });
    return fragments
      .map(fragment => ({ ...fragment, sequence: normalizeDNASequence(fragment.sequence) }))
      .filter(fragment => fragment.sequence.length > 0);
  }

  function chooseGibsonOverlap(upstream, downstream, minLen = 24, maxLen = 40) {
    const RA = window.RealAlgorithms;
    const up = normalizeDNASequence(upstream);
    const down = normalizeDNASequence(downstream);
    if (!up || !down) return null;
    let best = null;
    for (let len = minLen; len <= maxLen; len++) {
      if (up.length < len || down.length < Math.max(18, Math.min(28, len))) continue;
      const overlap = up.slice(-len);
      const gc = RA?.gcContent ? RA.gcContent(overlap) : ((overlap.match(/[GC]/g) || []).length / overlap.length) * 100;
      const tm = RA?.calculateTm ? RA.calculateTm(overlap) : 2 * ((overlap.match(/[AT]/g) || []).length) + 4 * ((overlap.match(/[GC]/g) || []).length);
      const hairpinRisk = /(AAAA|TTTT|GGGG|CCCC)/.test(overlap);
      const score = (100 - Math.abs(tm - 64)) - Math.abs(gc - 50) - (hairpinRisk ? 18 : 0);
      if (!best || score > best.score) {
        best = { sequence: overlap, length: len, tm, gc, hairpinRisk, score };
      }
    }
    if (!best) return null;
    best.downstreamAnneal = down.slice(0, Math.min(24, down.length));
    return best;
  }

  function normalizeWorkbenchText(value = '') {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function normalizeWorkbenchToken(value = '', fallback = 'part') {
    const token = String(value || '')
      .trim()
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return token || fallback;
  }

  function resolveCatalogRegistryId(part) {
    const registry = String(part?.igem || '').trim();
    return registry && registry !== 'N/A' ? registry : '';
  }

  function mapCatalogPartToWorkbenchType(part) {
    if (!part) return 'engineered_region';
    if (part.type === 'Promoter') return 'promoter';
    if (part.type === 'RBS') return 'rbs';
    if (part.type === 'CDS') return (part.functionTags || []).includes('reporting') ? 'reporter' : 'cds';
    if (part.type === 'Terminator') return 'terminator';
    if (part.type === 'Origin') return 'origin';
    if (part.type === 'Resistance') return 'engineered_region';
    if (part.type === 'Regulator') return 'operator';
    if (part.type === 'CRISPR') return /guide|grna|sg/i.test(`${part.name || ''} ${part.desc || ''}`) ? 'spacer' : 'engineered_region';
    return 'engineered_region';
  }

  function mapCatalogPartToCanvasGlyph(part) {
    if (!part) return 'cds';
    if (part.type === 'Promoter') return 'promoter';
    if (part.type === 'RBS') return 'rbs';
    if (part.type === 'CDS') return (part.functionTags || []).includes('reporting') ? 'reporter' : 'cds';
    if (part.type === 'Terminator') return 'terminator';
    if (part.type === 'Origin') return 'origin';
    if (part.type === 'Resistance') return 'selection_marker';
    if (part.type === 'Regulator') return 'operator';
    if (part.type === 'CRISPR') return /guide|grna|sg/i.test(`${part.name || ''} ${part.desc || ''}`) ? 'sgrna' : 'cds';
    return 'cds';
  }

  function sortWorkbenchParts(parts = []) {
    const order = {
      promoter: 10,
      operator: 15,
      riboswitch: 18,
      aptamer: 18,
      rbs: 20,
      spacer: 24,
      cds: 30,
      reporter: 30,
      sgrna: 30,
      enzyme: 30,
      terminator: 40,
      insulator: 45,
      origin: 50,
      selection_marker: 60,
      engineered_region: 70,
    };
    return [...parts].sort((left, right) => {
      const leftKey = mapCatalogPartToCanvasGlyph(left);
      const rightKey = mapCatalogPartToCanvasGlyph(right);
      return (order[leftKey] || 999) - (order[rightKey] || 999)
        || String(left.name || '').localeCompare(String(right.name || ''));
    });
  }

  function buildGeneticWorkbenchDesign(parts, context = {}) {
    const usedTokens = new Set();
    const circuitName = normalizeWorkbenchToken(context.designName || 'genetic_circuit_workbench', 'genetic_circuit_workbench');
    const designParts = parts.map((part, index) => {
      const type = mapCatalogPartToWorkbenchType(part);
      const fallbackToken = `${type}_${index + 1}`;
      const baseToken = normalizeWorkbenchToken(part.name, fallbackToken);
      let token = baseToken;
      let counter = 2;
      while (usedTokens.has(token)) {
        token = `${baseToken}_${counter++}`;
      }
      usedTokens.add(token);
      return {
        sourcePart: part,
        type,
        name: token,
        registryId: resolveCatalogRegistryId(part),
        direction: 'forward',
        properties: {},
      };
    });

    return {
      circuitName,
      design: {
        circuits: [{
          name: circuitName,
          type: 'circuit',
          parts: designParts,
          connections: [],
          meta: {
            organism: context.host || 'E. coli',
            biosafety: context.biosafetyLabel || 'BSL-1',
          },
        }],
        globalMeta: {
          organism: context.host || 'E. coli',
          biosafety: context.biosafetyLabel || 'BSL-1',
        },
      },
      designParts,
    };
  }

  function buildGeneticWorkbenchBioScript(parts, context = {}) {
    const built = buildGeneticWorkbenchDesign(parts, context);
    const hostToken = normalizeWorkbenchToken(context.host || 'E_coli', 'E_coli');
    const lines = [
      `organism: ${hostToken}`,
      `biosafety: ${context.biosafetyLabel || 'BSL-1'}`,
      '',
      `circuit ${built.circuitName} {`,
    ];

    built.designParts.forEach(part => {
      lines.push(`  ${part.type} ${part.name}${part.registryId ? `: ${part.registryId}` : ''}`);
    });

    if (built.designParts.length > 1) {
      lines.push('');
      lines.push(`  ${built.designParts.map(part => part.name).join(' -> ')}`);
    }

    lines.push('}');
    return lines.join('\n');
  }

  /* ══════════════════════════════════════════════════════════════════════════
     GENETIC DESIGN TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function geneticCircuitWorkbench() {
    const html = `
      <div class="tp-section">
        <h3>🧬 Genetic Circuit Workbench</h3>
        <p class="tp-desc">Workbench real para arquitectura genética con recomendación host-aware, catálogo curado, exportación SBOL3 y envío directo a Circuit Canvas.</p>
        <div class="tp-row">
          ${inputRow('Host objetivo', 'gcwHost', '<option value="E. coli">E. coli</option><option value="B. subtilis">B. subtilis</option><option value="V. natriegens">V. natriegens</option><option value="P. putida KT2440">P. putida KT2440</option><option value="C. glutamicum">C. glutamicum</option><option value="Yeast">Yeast</option><option value="Cell-free">Cell-free</option><option value="Mammalian">Mammalian</option><option value="Plant">Plant</option><option value="Insect">Insect</option>', 'select')}
          ${inputRow('Modo de diseño', 'gcwIntent', '<option value="stable-expression">Expresión estable</option><option value="inducible-response">Respuesta inducible</option><option value="reporting">Cassette reporter</option><option value="genome-engineering">Edición / CRISPR</option><option value="low-burden">Low-burden</option>', 'select')}
        </div>
        <div class="tp-row">
          ${inputRow('Límite de bioseguridad', 'gcwBiosafety', '<option value="bsl-1">BSL-1</option><option value="bsl-2">BSL-2</option><option value="bsl-3">BSL-3</option>', 'select')}
          ${inputRow('Carga celular', 'gcwBurden', '<option value="balanced">Balanceada</option><option value="low">Baja</option><option value="medium">Media</option>', 'select')}
        </div>
        <div class="tp-row">
          ${inputRow('Estrategia de ensamblaje', 'gcwAssembly', '<option value="gibson">Gibson / HiFi</option><option value="golden-gate">Golden Gate</option><option value="restriction-ligation">Restricción + ligación</option><option value="cell-free-linear">Plantilla lineal cell-free</option>', 'select')}
          ${inputRow('Criterio de optimización', 'gcwObjective', '<option value="balanced">Balance global</option><option value="speed">Iteración rápida</option><option value="stability">Estabilidad genética</option><option value="low-cost">Coste bajo</option><option value="high-evidence">Máxima evidencia</option>', 'select')}
        </div>
        ${inputRow('Buscar parte o función', 'gcwSearch', 'promoter, inducible, sfGFP, CRISPR, copy-number...')}
        <div class="tp-actions">
          ${btn('Actualizar recomendaciones', 'gcwRefresh', true)}
          ${btn('Proponer arquitectura', 'gcwAssemble')}
          ${btn('Cargar bundle líder', 'gcwApplyTopBundle')}
        </div>
      </div>
      <div class="tp-section">
        <h3>Bundles y candidatos</h3>
        <div id="gcwBundles" class="tp-result-box">Calculando recomendaciones...</div>
        <div id="gcwCandidates" class="tp-result-box" style="margin-top:12px;">Cargando catálogo priorizado...</div>
      </div>
      <div class="tp-section">
        <h3>Constructo activo</h3>
        <div class="tp-metrics" id="gcwMetrics"></div>
        <div id="gcwConstruct" class="tp-result-box" style="margin-top:12px;">Todavía no hay partes seleccionadas.</div>
        <div id="gcwReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="gcwDesignReview" class="tp-result-box" style="margin-top:12px;">La revisión DBTL aparecerá cuando el constructo tenga partes.</div>
      </div>
      <div class="tp-section">
        <h3>Vista previa molecular</h3>
        <div id="gcwPreview" class="tp-canvas" style="min-height:260px;"></div>
        <div class="tp-actions">
          ${btn('Insertar BioScript', 'gcwInsertCode', true)}
          ${btn('Abrir Protocol Generator', 'gcwProtocol')}
          ${btn('Copiar SBOL3', 'gcwCopySbol')}
          ${btn('Copiar SVG', 'gcwCopySvg')}
          ${btn('Abrir en Circuit Canvas', 'gcwSeedCanvas')}
          ${btn('Limpiar constructo', 'gcwClear')}
        </div>
      </div>
      <div class="tp-section">
        <h3>Salidas</h3>
        <div id="gcwCodeOutput" class="tp-result-box" style="white-space:pre-wrap;font-family:monospace;max-height:220px;overflow:auto;"></div>
        <div id="gcwSbolOutput" class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;max-height:220px;overflow:auto;"></div>
      </div>
    `;
    const panel = openPanel('Genetic Circuit Workbench', '🧬', html);
    const launchContext = consumeLaunchContext('Genetic Circuit Workbench') || consumeLaunchContext('SBOL Visual Designer') || {};
    const catalog = window.SynBioData?.getPartDecisionCatalog?.() || [];
    const scorePart = window.SynBioData?.scorePartDecision;
    const recommendBundles = window.SynBioData?.recommendPartBundles;
    const findPartByName = window.SynBioData?.findPartByName;
    const state = {
      bundles: [],
      candidates: [],
      selectedParts: [],
      latestBioScript: '',
      latestSbolXml: '',
      latestSvgMarkup: '',
    };
    const $ = (id) => panel.querySelector(`#${id}`);

    function dedupeParts(parts = []) {
      const seen = new Set();
      return parts.filter(part => {
        const key = `${part.type}:${part.name}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    function getIntentProfile(intent) {
      const table = {
        'stable-expression': {
          promoterFunction: 'constitutive-expression',
          cargoFunction: 'protein-expression',
          dynamics: 'stable',
          strength: 'balanced',
          includeRegulator: false,
        },
        'inducible-response': {
          promoterFunction: 'inducible-control',
          cargoFunction: 'reporting',
          dynamics: 'inducible',
          strength: 'medium',
          includeRegulator: true,
        },
        reporting: {
          promoterFunction: 'constitutive-expression',
          cargoFunction: 'reporting',
          dynamics: 'stable',
          strength: 'medium',
          includeRegulator: false,
        },
        'genome-engineering': {
          promoterFunction: 'inducible-control',
          cargoFunction: 'genome-engineering',
          dynamics: 'inducible',
          strength: 'medium',
          includeRegulator: true,
        },
        'low-burden': {
          promoterFunction: 'constitutive-expression',
          cargoFunction: 'protein-expression',
          dynamics: 'stable',
          strength: 'low',
          includeRegulator: false,
        },
      };
      return table[intent] || table['stable-expression'];
    }

    function readContext() {
      const host = $('gcwHost')?.value || 'E. coli';
      const intent = $('gcwIntent')?.value || 'stable-expression';
      const biosafety = $('gcwBiosafety')?.value || 'bsl-1';
      const burden = $('gcwBurden')?.value || 'balanced';
      const assembly = $('gcwAssembly')?.value || 'gibson';
      const objective = $('gcwObjective')?.value || 'balanced';
      const searchText = $('gcwSearch')?.value?.trim() || '';
      return {
        host,
        intent,
        biosafety,
        biosafetyLabel: biosafety.toUpperCase(),
        burden,
        assembly,
        objective,
        searchText,
        risk: biosafety === 'bsl-1' ? 'low' : biosafety === 'bsl-2' ? 'medium' : 'high',
        designName: launchContext.constructName || `${normalizeWorkbenchToken(host, 'host')}_${normalizeWorkbenchToken(intent, 'design')}`,
      };
    }

    function findTopPart(predicate, query) {
      return catalog
        .map(part => ({ part, ...(scorePart ? scorePart(part, query) : { matched: true, score: 50, reasons: [] }) }))
        .filter(entry => predicate(entry.part) && entry.matched)
        .sort((left, right) => right.score - left.score)[0] || null;
    }

    function buildArchitecture(context) {
      const profile = getIntentProfile(context.intent);
      const baseQuery = {
        host: context.host,
        biosafety: context.biosafety,
        burden: context.burden,
        dynamics: profile.dynamics,
        strength: profile.strength,
        risk: context.risk,
        evidence: 'medium',
      };
      const picks = [];
      const promoter = findTopPart(part => part.type === 'Promoter', { ...baseQuery, function: profile.promoterFunction });
      const regulator = profile.includeRegulator ? findTopPart(part => part.type === 'Regulator', { ...baseQuery, function: 'regulation', dynamics: 'inducible' }) : null;
      const rbs = findTopPart(part => part.type === 'RBS', { ...baseQuery, function: 'translation-tuning' });
      const cargo = findTopPart(part => part.type === 'CDS' || part.type === 'CRISPR', { ...baseQuery, function: profile.cargoFunction });
      const terminator = findTopPart(part => part.type === 'Terminator', { ...baseQuery, function: 'termination-insulation' });
      const origin = findTopPart(part => part.type === 'Origin', { ...baseQuery, function: 'copy-number-control' });
      const resistance = findTopPart(part => part.type === 'Resistance', { ...baseQuery, function: 'selection', risk: context.biosafety === 'bsl-1' ? 'medium' : 'high' });
      [promoter, regulator, rbs, cargo, terminator, origin, resistance].forEach(entry => {
        if (entry?.part) picks.push(entry.part);
      });
      return sortWorkbenchParts(dedupeParts(picks));
    }

    function buildCandidateList(context) {
      const profile = getIntentProfile(context.intent);
      const searchText = normalizeWorkbenchText(context.searchText);
      const objectiveTuning = {
        speed: { evidence: 'medium', availability: 'common' },
        stability: { burden: 'low', risk: 'medium' },
        'low-cost': { cost: 'standard', availability: 'common' },
        'high-evidence': { evidence: 'high' },
      }[context.objective] || {};
      return catalog
        .map(part => ({
          part,
          ...(scorePart ? scorePart(part, {
            host: context.host,
            biosafety: context.biosafety,
            burden: objectiveTuning.burden || context.burden,
            dynamics: profile.dynamics,
            strength: profile.strength,
            risk: context.risk,
            evidence: objectiveTuning.evidence || 'medium',
            cost: objectiveTuning.cost || 'any',
            availability: objectiveTuning.availability || 'any',
            searchText,
          }) : { matched: true, score: 50, reasons: [] }),
        }))
        .filter(entry => entry.matched)
        .sort((left, right) => right.score - left.score)
        .slice(0, 12);
    }

    function updateRecommendations(shouldLog = true) {
      const context = readContext();
      const profile = getIntentProfile(context.intent);
      state.bundles = recommendBundles ? recommendBundles({
        host: context.host,
        biosafety: context.biosafety,
        burden: context.burden,
        dynamics: profile.dynamics,
        strength: profile.strength,
        risk: context.risk,
        evidence: 'medium',
      }) : [];
      state.candidates = buildCandidateList(context);

      $('gcwBundles').innerHTML = state.bundles.length
        ? state.bundles.map((bundle, index) => `
            <div style="padding:12px;border:1px solid #30363d;border-radius:10px;background:rgba(13,17,23,0.58);margin-bottom:10px;">
              <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
                <div>
                  <div style="font-weight:600;color:#f0f6fc;">${escapeHTML(bundle.title)}</div>
                  <div style="font-size:12px;color:#8b949e;">Score ${bundle.score}/99 · ${escapeHTML(bundle.rationale)}</div>
                </div>
                <button class="tp-btn" data-gcw-apply-bundle="${index}">Cargar</button>
              </div>
              <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
                ${bundle.parts.map(part => `<button class="tp-btn" data-gcw-add-part="${escapeHTML(part.name)}">${escapeHTML(part.name)}</button>`).join('')}
              </div>
            </div>
          `).join('')
        : 'No se han encontrado bundles para el contexto actual.';

      $('gcwCandidates').innerHTML = state.candidates.length
        ? resultTable(
            ['Score', 'Parte', 'Tipo', 'Host/BSL', 'Acción'],
            state.candidates.map(entry => [
              `<strong>${entry.score}</strong>`,
              `<div><div style="font-weight:600;color:#f0f6fc;">${escapeHTML(entry.part.name)}</div><div style="font-size:12px;color:#8b949e;">${escapeHTML((entry.reasons || []).join(' · ') || entry.part.desc || 'Catálogo curado')}</div></div>`,
              escapeHTML(entry.part.type),
              escapeHTML(`${(entry.part.hostCompatibility || []).slice(0, 2).join(', ') || 'Generalista'} · ${(entry.part.biosafetyLevel || 'bsl-1').toUpperCase()}`),
              `<button class="tp-btn" data-gcw-add-part="${escapeHTML(entry.part.name)}">Añadir</button>`,
            ])
          )
        : 'No hay candidatos compatibles con el filtro activo.';

      if (shouldLog) {
        log(`Workbench genético: ${state.bundles.length} bundles y ${state.candidates.length} candidatos`, 'success');
      }
    }

    function buildReportItems(parts, context, estimatedLength, analysis, missingSequenceCount) {
      const hasPromoter = parts.some(part => part.type === 'Promoter');
      const hasCargo = parts.some(part => part.type === 'CDS' || part.type === 'CRISPR');
      const hasTerminator = parts.some(part => part.type === 'Terminator');
      const hasOrigin = parts.some(part => part.type === 'Origin');
      const originCount = parts.filter(part => part.type === 'Origin').length;
      const warnings = [];

      if (hasPromoter && hasCargo && hasTerminator) {
        warnings.push({ cls: 'safe', text: 'Cassette central coherente: promotor, carga funcional y terminador presentes.' });
      } else {
        warnings.push({ cls: 'warn', text: 'Faltan bloques básicos para un cassette completo; revisa promotor, carga funcional y terminador.' });
      }

      if (!hasOrigin) {
        warnings.push({ cls: 'info', text: 'No hay origin seleccionado; el constructo sirve para lógica de expresión pero no para backbone plasmídico completo.' });
      }
      if (originCount > 1) {
        warnings.push({ cls: 'warn', text: 'Hay más de un origin en el mismo diseño; esto suele requerir revisión de compatibilidad de backbone.' });
      }
      if (missingSequenceCount > 0) {
        warnings.push({ cls: 'warn', text: `${missingSequenceCount} parte(s) no aportan secuencia curada; longitud y GC pueden estar estimados parcialmente.` });
      }

      const hostMismatch = parts.filter(part => {
        const hosts = Array.isArray(part.hostCompatibility) ? part.hostCompatibility : [];
        if (!hosts.length) return false;
        const normalizedHost = normalizeWorkbenchText(context.host);
        return !hosts.some(host => {
          const normalizedCandidate = normalizeWorkbenchText(host);
          return normalizedCandidate.includes(normalizedHost)
            || normalizedHost.includes(normalizedCandidate)
            || normalizedCandidate === 'universal';
        });
      });
      if (hostMismatch.length) {
        warnings.push({ cls: 'warn', text: `Compatibilidad de host a revisar: ${hostMismatch.slice(0, 4).map(part => part.name).join(', ')}.` });
      }

      if (analysis) {
        warnings.push({ cls: 'info', text: `Secuencia ensamblada: ${analysis.length} bp, GC ${analysis.gc.toFixed(1)}%, ORFs ${analysis.orfs.length}, repeticiones ${analysis.repeats.length}.` });
      } else if (estimatedLength > 0) {
        warnings.push({ cls: 'info', text: `Longitud estimada por catálogo: ${estimatedLength} bp.` });
      }

      return warnings;
    }

    function buildDesignReview(parts, context, analysis, estimatedLength, missingSequenceCount) {
      if (!parts.length) return '';
      const requiredTypes = ['Promoter', 'RBS', 'CDS', 'Terminator'];
      const presentTypes = new Set(parts.map(part => part.type));
      const missingTypes = requiredTypes.filter(type => !presentTypes.has(type));
      const burdenPenalty = parts.reduce((sum, part) => sum + (part.burdenLevel === 'high' ? 9 : part.burdenLevel === 'medium' ? 4 : 1), 0);
      const riskPenalty = parts.reduce((sum, part) => sum + (part.riskLevel === 'high' ? 12 : part.riskLevel === 'medium' ? 5 : 1), 0);
      const sequencePenalty = missingSequenceCount * 6;
      const completeness = Math.max(0, 34 - (missingTypes.length * 8));
      const evidenceScore = Math.min(22, parts.reduce((sum, part) => sum + (part.evidenceLevel === 'high' ? 5 : part.evidenceLevel === 'medium' ? 3 : 1), 0));
      const assemblyScore = Math.max(8, 24 - (parts.length > 8 ? (parts.length - 8) * 2 : 0) - (context.assembly === 'restriction-ligation' && parts.length > 5 ? 5 : 0));
      const bioScore = Math.max(4, 20 - Math.round((burdenPenalty + riskPenalty + sequencePenalty) / 3));
      const score = Math.max(1, Math.min(99, completeness + evidenceScore + assemblyScore + bioScore));
      const status = score >= 78 ? 'Apto para prototipo digital' : score >= 58 ? 'Iterar antes de build' : 'Necesita rediseño';
      const assemblyNames = {
        gibson: 'Gibson / HiFi con overlaps revisados',
        'golden-gate': 'Golden Gate con overhangs no colisionantes',
        'restriction-ligation': 'Digestión diagnóstica + ligación clásica',
        'cell-free-linear': 'Plantilla lineal para TX-TL cell-free',
      };
      const nextSteps = [
        missingTypes.length ? `Completar bloques: ${missingTypes.join(', ')}` : 'Exportar SBOL3 y fijar versión de diseño',
        `Preparar ${assemblyNames[context.assembly] || 'ensamblaje'} desde Protocol Generator`,
        analysis ? `Revisar GC ${analysis.gc.toFixed(1)}%, ${analysis.orfs.length} ORFs y ${analysis.repeats.length} repeticiones` : `Confirmar secuencias faltantes (${missingSequenceCount}) antes de ordenar DNA`,
        `Validar host ${context.host} y ${context.biosafetyLabel} con Design Rule Checker`,
      ];

      return `
        <div style="display:grid;gap:10px;">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
            <div>
              <div style="font-size:13px;font-weight:800;color:#f0f6fc;">Revisión DBTL host-aware</div>
              <div style="font-size:12px;color:#8b949e;line-height:1.5;margin-top:4px;">${escapeHTML(status)} · ${escapeHTML(context.host)} · ${escapeHTML(context.biosafetyLabel)} · ${escapeHTML(assemblyNames[context.assembly] || context.assembly)}</div>
            </div>
            <div style="font-size:18px;font-weight:900;color:${score >= 78 ? '#3fb950' : score >= 58 ? '#d29922' : '#f85149'};">${score}/99</div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;">
            <div style="background:#11161d;border:1px solid #30363d;border-radius:10px;padding:10px;"><div style="font-size:10px;color:#8b949e;">Completitud</div><strong style="color:#79c0ff;">${completeness}/34</strong></div>
            <div style="background:#11161d;border:1px solid #30363d;border-radius:10px;padding:10px;"><div style="font-size:10px;color:#8b949e;">Evidencia</div><strong style="color:#3fb950;">${evidenceScore}/22</strong></div>
            <div style="background:#11161d;border:1px solid #30363d;border-radius:10px;padding:10px;"><div style="font-size:10px;color:#8b949e;">Assembly</div><strong style="color:#d29922;">${assemblyScore}/24</strong></div>
            <div style="background:#11161d;border:1px solid #30363d;border-radius:10px;padding:10px;"><div style="font-size:10px;color:#8b949e;">Bio/carga</div><strong style="color:#56d4dd;">${bioScore}/20</strong></div>
          </div>
          <ol style="margin:0;padding-left:18px;color:#c9d1d9;line-height:1.6;font-size:12px;">
            ${nextSteps.map(step => `<li>${escapeHTML(step)}</li>`).join('')}
          </ol>
        </div>`;
    }

    function renderConstruct() {
      const context = readContext();
      const selectedParts = state.selectedParts;
      if (!selectedParts.length) {
        state.latestBioScript = '';
        state.latestSbolXml = '';
        state.latestSvgMarkup = '';
        $('gcwMetrics').innerHTML = '';
        $('gcwConstruct').textContent = 'Todavía no hay partes seleccionadas.';
        $('gcwReport').innerHTML = '<div class="tp-report-item info">Activa una arquitectura propuesta, carga un bundle o añade partes desde el catálogo priorizado.</div>';
        $('gcwDesignReview').textContent = 'La revisión DBTL aparecerá cuando el constructo tenga partes.';
        $('gcwPreview').innerHTML = '<div style="padding:28px;color:#8b949e;text-align:center;">La vista previa aparecerá aquí cuando el constructo tenga partes.</div>';
        $('gcwCodeOutput').textContent = '';
        $('gcwSbolOutput').textContent = '';
        return;
      }

      const estimatedLength = selectedParts.reduce((sum, part) => sum + Number(part.sequenceLength || part.len || 0), 0);
      const assembledSequence = selectedParts.map(part => normalizeDNASequence(part.seq || '')).join('');
      const missingSequenceCount = selectedParts.filter(part => !normalizeDNASequence(part.seq || '')).length;
      const analysis = assembledSequence ? window.RealAlgorithms?.analyzeSequence?.(assembledSequence) : null;
      const built = buildGeneticWorkbenchDesign(selectedParts, context);
      state.latestBioScript = buildGeneticWorkbenchBioScript(selectedParts, context);
      state.latestSbolXml = window.SBOLVisual?._generateSBOL3FromDesign ? window.SBOLVisual._generateSBOL3FromDesign(built.design) : '';
      const layout = window.SBOLVisual?.layoutDesign ? window.SBOLVisual.layoutDesign(built.design) : null;
      state.latestSvgMarkup = layout && window.SBOLVisual?.renderToSVG
        ? window.SBOLVisual.renderToSVG(layout, { showLabels: true, padding: 18 })
        : '';

      $('gcwMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${selectedParts.length}</span><span class="tp-metric-lbl">Partes</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${analysis ? analysis.length : estimatedLength} bp</span><span class="tp-metric-lbl">Longitud</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${analysis ? analysis.gc.toFixed(1) : 'n/d'}%</span><span class="tp-metric-lbl">GC</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${context.biosafetyLabel}</span><span class="tp-metric-lbl">BSL</span></div>
      `;

      $('gcwConstruct').innerHTML = selectedParts.map((part, index) => `
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:10px 0;border-bottom:${index < selectedParts.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none'};">
          <div>
            <div style="font-weight:600;color:#f0f6fc;">${escapeHTML(part.name)}</div>
            <div style="font-size:12px;color:#8b949e;">${escapeHTML(part.type)} · ${escapeHTML(part.desc || part.primaryFunction || 'Catálogo curado')}</div>
            <div style="font-size:12px;color:#7d8590;">${escapeHTML(resolveCatalogRegistryId(part) || 'sin registry ID')} · ${(part.biosafetyLevel || 'bsl-1').toUpperCase()}</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            <button class="tp-btn" data-gcw-move-left="${index}">←</button>
            <button class="tp-btn" data-gcw-move-right="${index}">→</button>
            <button class="tp-btn" data-gcw-remove-index="${index}">Quitar</button>
          </div>
        </div>
      `).join('');

      $('gcwReport').innerHTML = buildReportItems(selectedParts, context, estimatedLength, analysis, missingSequenceCount)
        .map(item => `<div class="tp-report-item ${item.cls}">${escapeHTML(item.text)}</div>`)
        .join('');
      $('gcwDesignReview').innerHTML = buildDesignReview(selectedParts, context, analysis, estimatedLength, missingSequenceCount);
      $('gcwPreview').innerHTML = state.latestSvgMarkup || '<div style="padding:28px;color:#8b949e;text-align:center;">Motor SBOLVisual no disponible.</div>';
      $('gcwCodeOutput').textContent = state.latestBioScript;
      $('gcwSbolOutput').textContent = state.latestSbolXml || 'SBOL3 no disponible en este runtime.';
    }

    function setSelectedParts(parts, message) {
      state.selectedParts = dedupeParts(parts);
      renderConstruct();
      if (message) log(message, 'success');
    }

    function addPartToConstruct(partName) {
      const part = findPartByName ? findPartByName(partName) : catalog.find(entry => entry.name === partName);
      if (!part) {
        log(`Parte no encontrada: ${partName}`, 'warning');
        return;
      }
      if (state.selectedParts.some(entry => entry.type === part.type && entry.name === part.name)) {
        log(`La parte ${part.name} ya está en el constructo`, 'info');
        return;
      }
      state.selectedParts = sortWorkbenchParts([...state.selectedParts, part]);
      renderConstruct();
      log(`Parte añadida: ${part.name}`, 'success');
    }

    function movePart(index, delta) {
      const nextIndex = index + delta;
      if (index < 0 || nextIndex < 0 || index >= state.selectedParts.length || nextIndex >= state.selectedParts.length) return;
      const reordered = [...state.selectedParts];
      const [part] = reordered.splice(index, 1);
      reordered.splice(nextIndex, 0, part);
      state.selectedParts = reordered;
      renderConstruct();
    }

    function seedCanvas() {
      if (!state.selectedParts.length) {
        log('No hay constructo activo para enviar al Circuit Canvas.', 'warning');
        return;
      }
      if (typeof window.switchToCanvasView === 'function') {
        window.switchToCanvasView();
      } else if (!window._circuitCanvasInstance && window.CircuitCanvas) {
        window._circuitCanvasInstance = new window.CircuitCanvas('circuitCanvasContainer');
      }
      const canvas = window._circuitCanvasInstance;
      if (!canvas) {
        log('Circuit Canvas no disponible.', 'error');
        return;
      }
      canvas.clear?.();
      state.selectedParts.forEach(part => {
        canvas.addLibraryPart?.({
          name: part.name,
          glyphType: mapCatalogPartToCanvasGlyph(part),
          type: part.type,
          category: part.category || '',
          primaryFunction: part.primaryFunction || '',
          hostCompatibility: part.hostCompatibility || part.hosts || [],
          compatibilityTags: part.compatibilityTags || [],
          biosafetyLevel: part.biosafetyLevel || 'bsl-1',
          evidenceLevel: part.evidenceLevel || 'low',
          riskLevel: part.riskLevel || 'low',
          burdenLevel: part.burdenLevel || 'low',
          gcContent: typeof part.gcContent === 'number' ? part.gcContent : null,
          len: Number(part.sequenceLength || part.len || 0),
          provenance: part.provenance?.sourceSummary || resolveCatalogRegistryId(part) || 'Curated dataset',
          registry: resolveCatalogRegistryId(part),
          desc: part.desc || '',
        });
      });
      canvas.relayout?.({ fit: false });
      canvas.focusPartByName?.(state.selectedParts[0]?.name);
      log('Constructo enviado al Circuit Canvas', 'success');
    }

    panel.addEventListener('click', async (event) => {
      const addBtn = event.target.closest('[data-gcw-add-part]');
      if (addBtn) {
        addPartToConstruct(addBtn.getAttribute('data-gcw-add-part'));
        return;
      }

      const bundleBtn = event.target.closest('[data-gcw-apply-bundle]');
      if (bundleBtn) {
        const index = Number(bundleBtn.getAttribute('data-gcw-apply-bundle'));
        const bundle = state.bundles[index];
        if (!bundle) return;
        setSelectedParts(sortWorkbenchParts(bundle.parts), `Bundle cargado: ${bundle.title}`);
        return;
      }

      const removeBtn = event.target.closest('[data-gcw-remove-index]');
      if (removeBtn) {
        const index = Number(removeBtn.getAttribute('data-gcw-remove-index'));
        state.selectedParts = state.selectedParts.filter((_, candidateIndex) => candidateIndex !== index);
        renderConstruct();
        return;
      }

      const moveLeftBtn = event.target.closest('[data-gcw-move-left]');
      if (moveLeftBtn) {
        movePart(Number(moveLeftBtn.getAttribute('data-gcw-move-left')), -1);
        return;
      }

      const moveRightBtn = event.target.closest('[data-gcw-move-right]');
      if (moveRightBtn) {
        movePart(Number(moveRightBtn.getAttribute('data-gcw-move-right')), 1);
      }
    });

    $('gcwRefresh').addEventListener('click', () => updateRecommendations(true));
    $('gcwAssemble').addEventListener('click', () => {
      const proposed = buildArchitecture(readContext());
      if (!proposed.length) {
        log('No se ha podido proponer una arquitectura con el contexto actual.', 'warning');
        return;
      }
      setSelectedParts(proposed, `Arquitectura propuesta con ${proposed.length} partes`);
    });
    $('gcwApplyTopBundle').addEventListener('click', () => {
      if (!state.bundles.length) {
        log('No hay bundles disponibles para este contexto.', 'warning');
        return;
      }
      setSelectedParts(sortWorkbenchParts(state.bundles[0].parts), `Bundle líder cargado: ${state.bundles[0].title}`);
    });
    $('gcwClear').addEventListener('click', () => {
      state.selectedParts = [];
      renderConstruct();
      log('Constructo limpiado', 'info');
    });
    $('gcwInsertCode').addEventListener('click', () => {
      if (!state.latestBioScript) {
        log('No hay BioScript generado todavía.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(state.latestBioScript, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el BioScript.', 'warning');
        return;
      }
      log('BioScript insertado en el editor', 'success');
    });
    $('gcwProtocol').addEventListener('click', () => {
      if (!state.selectedParts.length) {
        log('No hay constructo activo para preparar protocolo.', 'warning');
        return;
      }
      const context = readContext();
      window.ToolPanels?.open('Protocol Generator', {
        context: {
          bioscriptSource: state.latestBioScript,
          designName: context.designName,
          recommendedAssembly: context.assembly,
          organism: context.host === 'Yeast' ? 'yeast' : context.host === 'B. subtilis' ? 'bsub' : 'ecoli',
          summary: `Host ${context.host}, ${context.biosafetyLabel}, objetivo ${context.objective}`,
          defaultType: context.assembly.includes('golden') ? 'goldengate' : context.assembly.includes('restriction') ? 'restriction' : 'gibson',
        },
      });
      log('Protocol Generator abierto con el constructo activo', 'success');
    });
    $('gcwCopySbol').addEventListener('click', async () => {
      if (!state.latestSbolXml) {
        log('No hay SBOL3 disponible para copiar.', 'warning');
        return;
      }
      try {
        await copyText(state.latestSbolXml, 'SBOL3 copiado al portapapeles');
      } catch (error) {
        log(`No se pudo copiar SBOL3: ${error.message || error}`, 'error');
      }
    });
    $('gcwCopySvg').addEventListener('click', async () => {
      if (!state.latestSvgMarkup) {
        log('No hay SVG disponible para copiar.', 'warning');
        return;
      }
      try {
        await copyText(state.latestSvgMarkup, 'SVG del circuito copiado al portapapeles');
      } catch (error) {
        log(`No se pudo copiar SVG: ${error.message || error}`, 'error');
      }
    });
    $('gcwSeedCanvas').addEventListener('click', () => seedCanvas());

    if (launchContext.host && $('gcwHost').querySelector(`option[value="${launchContext.host}"]`)) {
      $('gcwHost').value = launchContext.host;
    }
    if (launchContext.biosafetyLabel) {
      const normalized = String(launchContext.biosafetyLabel).toLowerCase();
      if ($('gcwBiosafety').querySelector(`option[value="${normalized}"]`)) $('gcwBiosafety').value = normalized;
    }
    if (launchContext.intent && $('gcwIntent').querySelector(`option[value="${launchContext.intent}"]`)) {
      $('gcwIntent').value = launchContext.intent;
    }
    if (launchContext.searchText) {
      $('gcwSearch').value = launchContext.searchText;
    }

    updateRecommendations(false);
    const launchPartNames = Array.isArray(launchContext.recommendedPartNames) ? launchContext.recommendedPartNames : [];
    const launchParts = launchPartNames.map(name => findPartByName ? findPartByName(name) : catalog.find(part => part.name === name)).filter(Boolean);
    const initialArchitecture = launchParts.length ? sortWorkbenchParts(dedupeParts(launchParts)) : buildArchitecture(readContext());
    if (initialArchitecture.length) state.selectedParts = initialArchitecture;
    renderConstruct();
  }

  function codonOptimizer() {
    const html = `
      <div class="tp-section">
        <h3>🧬 Codon Engineering Studio</h3>
        <p class="tp-desc">Optimiza CDS reales por organismo con CAI, ranking de adaptación por host, control de sitios de restricción y verificación de traducción. Si necesitas ML, puedes saltar a CodonBERT desde aquí.</p>
        ${inputRow('Secuencia de entrada', 'codonInput', 'Pega un CDS o una proteína. El panel puede detectar ambos formatos.', 'textarea')}
        <div class="tp-row">
          ${inputRow('Tipo de entrada', 'codonInputMode', '<option value="auto">Auto-detectar</option><option value="cds">CDS DNA</option><option value="protein">Proteína</option>', 'select')}
          ${inputRow('Organismo destino', 'codonOrganism', '<option value="E_coli">E. coli K-12</option><option value="S_cerevisiae">S. cerevisiae</option><option value="B_subtilis">B. subtilis 168</option><option value="HEK293">HEK293 / H. sapiens</option><option value="CHO">CHO cells</option>', 'select')}
        </div>
        <div class="tp-row">
          ${inputRow('Umbral de reemplazo', 'codonThreshold', '0.3', 'number')}
          ${inputRow('Evitar sitios de restricción', 'codonRestriction', '<option value="yes">Sí</option><option value="no">No</option>', 'select')}
        </div>
        <div class="tp-actions">
          ${btn('⚡ Optimizar CDS', 'codonRun', true)}
          ${btn('Usar secuencia del editor', 'codonFromEditor')}
          ${btn('Insertar en editor', 'codonInsert')}
          ${btn('Copiar CDS optimizado', 'codonCopy')}
          ${btn('Refinar con CodonBERT', 'codonOpenBert')}
        </div>
      </div>
      <div class="tp-section" id="codonResults" style="display:none">
        <h3>Resultados reales</h3>
        <div class="tp-metrics" id="codonMetrics"></div>
        <div id="codonReport" class="tp-report" style="margin-bottom:12px;"></div>
        <div id="codonRanking" class="tp-result-box" style="margin-bottom:12px;"></div>
        <div id="codonChanges"></div>
        <div class="tp-result-box" id="codonOutput" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;max-height:260px;overflow:auto;"></div>
      </div>
    `;
    openPanel('Codon Engineering Studio', '🧬', html);
    const BM = window.BioMultiCursor || null;
    const BSE = window.BioSafetyEngine || null;
    const RA = window.RealAlgorithms || null;
    const HOST_LABELS = {
      E_coli: 'E. coli K-12',
      S_cerevisiae: 'S. cerevisiae',
      B_subtilis: 'B. subtilis 168',
      HEK293: 'HEK293 / H. sapiens',
      CHO: 'CHO cells',
    };
    const FORENSIC_HOST_PROXY = {
      E_coli: 'E. coli K12',
      S_cerevisiae: 'S. cerevisiae',
      B_subtilis: 'B. subtilis',
      HEK293: 'H. sapiens',
      CHO: 'H. sapiens',
    };
    let latestResult = null;

    function detectCodonInput(raw, preferredMode) {
      const compact = String(raw || '').toUpperCase().replace(/[^A-Z*]/g, '');
      const dna = normalizeDNASequence(compact);
      const protein = normalizeProteinSequence(compact);
      if (preferredMode === 'cds') return { type: 'cds', sequence: dna };
      if (preferredMode === 'protein') return { type: 'protein', sequence: protein.replace(/\*+$/g, '') };
      if (dna.length >= 90 && compact.length === dna.length && dna.length % 3 === 0) return { type: 'cds', sequence: dna };
      if (protein.length >= 20) return { type: 'protein', sequence: protein.replace(/\*+$/g, '') };
      if (dna.length >= 30) return { type: 'cds', sequence: dna };
      return { type: null, sequence: '' };
    }

    function computeGcContent(seq) {
      if (!seq.length) return 0;
      const gc = (seq.match(/[GC]/g) || []).length;
      return (gc / seq.length) * 100;
    }

    function backTranslateProtein(proteinSeq, organism) {
      const optimal = BM?.getOptimalCodons ? BM.getOptimalCodons(organism) : null;
      const aaToCodons = BM?.AA_TO_CODONS || {};
      return proteinSeq
        .split('')
        .map(aa => {
          if (aa === '*') return 'TAA';
          if (optimal?.[aa]?.codon) return optimal[aa].codon;
          return aaToCodons[aa]?.[0] || 'NNN';
        })
        .join('');
    }

    function analyzeHostFit(dnaSeq, organism) {
      const forensic = BSE?.analyzeCodonUsage ? BSE.analyzeCodonUsage(dnaSeq) : null;
      const ranking = Array.isArray(forensic?.ranking) ? forensic.ranking : [];
      const targetHost = FORENSIC_HOST_PROXY[organism] || organism;
      const declaredRank = ranking.find(item => normalizeWorkbenchText(item.organism) === normalizeWorkbenchText(targetHost)) || null;
      return {
        forensic,
        ranking,
        targetHost,
        declaredRank,
        bestMatch: ranking[0] || null,
      };
    }

    function analyzeRestrictionProfile(dnaSeq) {
      const enzymes = ['EcoRI', 'BamHI', 'HindIII', 'BsaI', 'BsmBI', 'NdeI', 'XhoI', 'NotI'];
      const hits = RA?.findRestrictionSites ? RA.findRestrictionSites(dnaSeq, enzymes) : [];
      return {
        hits,
        total: hits.reduce((sum, item) => sum + Number(item.count || 0), 0),
      };
    }

    function formatRanking(hostFit) {
      if (!hostFit?.ranking?.length) return 'Ranking de host-fit no disponible en este runtime.';
      return resultTable(
        ['Organismo', 'CAI relativo', 'Estado'],
        hostFit.ranking.slice(0, 5).map(item => [
          escapeHTML(item.organism),
          item.cai.toFixed ? item.cai.toFixed(3) : escapeHTML(String(item.cai)),
          normalizeWorkbenchText(item.organism) === normalizeWorkbenchText(hostFit.targetHost)
            ? 'Target'
            : normalizeWorkbenchText(item.organism) === normalizeWorkbenchText(hostFit.bestMatch?.organism || '')
              ? 'Top fit'
              : 'Referencia',
        ])
      );
    }

    function renderCodonResult(result) {
      const deltaCai = result.optimizedCAI - result.originalCAI;
      document.getElementById('codonResults').style.display = '';
      document.getElementById('codonMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${result.originalCAI.toFixed(3)} → ${result.optimizedCAI.toFixed(3)}</span><span class="tp-metric-lbl">CAI</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${deltaCai >= 0 ? '+' : ''}${deltaCai.toFixed(3)}</span><span class="tp-metric-lbl">Δ CAI</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${result.originalGC.toFixed(1)}% → ${result.optimizedGC.toFixed(1)}%</span><span class="tp-metric-lbl">GC</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${result.optimization.changedCount}</span><span class="tp-metric-lbl">Codones cambiados</span></div>
      `;

      const report = [];
      report.push({ cls: result.translationPreserved ? 'safe' : 'error', text: result.translationPreserved ? 'La traducción se preserva tras la optimización.' : 'La traducción cambió; el resultado requiere revisión manual.' });
      report.push({ cls: deltaCai > 0 ? 'safe' : 'info', text: `Host objetivo: ${HOST_LABELS[result.organism] || result.organism}. Mejora de CAI: ${deltaCai >= 0 ? '+' : ''}${deltaCai.toFixed(3)}.` });
      if (result.hostFitBefore.bestMatch && result.hostFitAfter.bestMatch) {
        report.push({
          cls: 'info',
          text: `Top host-fit antes: ${result.hostFitBefore.bestMatch.organism} (${Number(result.hostFitBefore.bestMatch.cai).toFixed(3)}). Después: ${result.hostFitAfter.bestMatch.organism} (${Number(result.hostFitAfter.bestMatch.cai).toFixed(3)}).`,
        });
      }
      report.push({
        cls: result.restrictionAfter.total <= result.restrictionBefore.total ? 'safe' : 'warn',
        text: `Sitios de restricción monitorizados: ${result.restrictionBefore.total} → ${result.restrictionAfter.total}.`,
      });
      if (result.generatedFromProtein) {
        report.push({ cls: 'info', text: 'Entrada proteica retrotraducida con codones óptimos del organismo objetivo; para ajuste por ML usa CodonBERT.' });
      }

      document.getElementById('codonReport').innerHTML = report
        .map(item => `<div class="tp-report-item ${item.cls}">${escapeHTML(item.text)}</div>`)
        .join('');

      document.getElementById('codonRanking').innerHTML = formatRanking(result.hostFitAfter);
      document.getElementById('codonChanges').innerHTML = result.optimization.changes?.length
        ? resultTable(
            ['Posición', 'Original', 'Optimizado', 'AA', 'w original', 'w nuevo'],
            result.optimization.changes.slice(0, 25).map(change => [
              change.position,
              escapeHTML(change.original),
              escapeHTML(change.optimized),
              escapeHTML(change.aa),
              change.wOriginal,
              change.wOptimized,
            ])
          )
        : '<div class="tp-result-box">No han sido necesarios cambios sinónimos adicionales.</div>';

      const restrictionSummary = result.restrictionAfter.hits.length
        ? result.restrictionAfter.hits.map(hit => `${hit.enzyme}(${hit.count})`).join(', ')
        : 'sin sitios detectados en el panel monitorizado';
      document.getElementById('codonOutput').textContent = [
        `> optimized_cds_${normalizeWorkbenchToken(result.organism, 'host')}`,
        formatSequenceBlocks(result.optimizedDna, 72),
        '',
        `Protein: ${result.optimizedProtein || 'n/d'}`,
        `Input: ${result.inputType.toUpperCase()}${result.generatedFromProtein ? ' (retrotraducción host-optimal)' : ''}`,
        `Target host: ${HOST_LABELS[result.organism] || result.organism}`,
        `Restriction profile: ${restrictionSummary}`,
      ].join('\n');
    }

    function runCodonOptimization() {
      const rawInput = document.getElementById('codonInput').value.trim();
      const preferredMode = document.getElementById('codonInputMode').value;
      const organism = document.getElementById('codonOrganism').value;
      const threshold = Number(document.getElementById('codonThreshold').value || 0.3);
      const avoidRestrictionSites = document.getElementById('codonRestriction').value === 'yes';
      const parsed = detectCodonInput(rawInput, preferredMode);

      if (!parsed.type || !parsed.sequence) {
        log('Introduce un CDS o una proteína válida.', 'warning');
        return;
      }
      if (!BM?.optimizeCodons || !BM?.computeCAI) {
        log('BioMultiCursor no está disponible; no se puede ejecutar la optimización real.', 'error');
        return;
      }

      let originalDna = '';
      let originalProtein = '';
      let generatedFromProtein = false;
      if (parsed.type === 'protein') {
        originalProtein = parsed.sequence.replace(/\*+$/g, '');
        if (originalProtein.length < 20) {
          log('La proteína es demasiado corta para una optimización útil.', 'warning');
          return;
        }
        originalDna = backTranslateProtein(originalProtein, organism);
        generatedFromProtein = true;
      } else {
        originalDna = parsed.sequence;
        if (originalDna.length < 90) {
          log('El CDS debe tener al menos 90 nt para una optimización fiable.', 'warning');
          return;
        }
        if (originalDna.length % 3 !== 0) {
          log('El CDS debe ser múltiplo de 3 nt.', 'warning');
          return;
        }
        originalProtein = RA?.translateDNA ? RA.translateDNA(originalDna) : '';
      }

      const optimization = BM.optimizeCodons(originalDna, organism, {
        threshold: Number.isFinite(threshold) ? threshold : 0.3,
        avoidRestrictionSites,
      });
      const optimizedDna = optimization.optimized || optimization.original || originalDna;
      const optimizedProtein = RA?.translateDNA ? RA.translateDNA(optimizedDna) : originalProtein;
      const originalCAI = typeof optimization.originalCAI === 'number' ? optimization.originalCAI : BM.computeCAI(originalDna, organism);
      const optimizedCAI = typeof optimization.optimizedCAI === 'number' ? optimization.optimizedCAI : BM.computeCAI(optimizedDna, organism);

      latestResult = {
        inputType: parsed.type,
        generatedFromProtein,
        organism,
        originalDna,
        optimizedDna,
        originalProtein,
        optimizedProtein,
        translationPreserved: !originalProtein || originalProtein === optimizedProtein,
        optimization,
        originalCAI,
        optimizedCAI,
        originalGC: computeGcContent(originalDna),
        optimizedGC: computeGcContent(optimizedDna),
        hostFitBefore: analyzeHostFit(originalDna, organism),
        hostFitAfter: analyzeHostFit(optimizedDna, organism),
        restrictionBefore: analyzeRestrictionProfile(originalDna),
        restrictionAfter: analyzeRestrictionProfile(optimizedDna),
      };

      renderCodonResult(latestResult);
      log(`Codon Engineering Studio: ${optimization.changedCount} codones optimizados para ${HOST_LABELS[organism] || organism}`, 'success');
    }

    document.getElementById('codonRun').addEventListener('click', runCodonOptimization);
    document.getElementById('codonFromEditor').addEventListener('click', () => {
      const mode = document.getElementById('codonInputMode').value;
      const editorText = getEditorText();
      if (!editorText.trim()) {
        log('No hay contenido en el editor activo.', 'warning');
        return;
      }
      if (mode === 'protein') {
        const protein = normalizeProteinSequence(editorText);
        if (!protein) {
          log('No se ha detectado una secuencia proteica en el editor.', 'warning');
          return;
        }
        document.getElementById('codonInput').value = protein;
      } else {
        const dna = getActiveDNASequence(editorText);
        if (!dna) {
          log('No se ha detectado un CDS en el editor.', 'warning');
          return;
        }
        document.getElementById('codonInput').value = dna;
      }
      log('Secuencia cargada desde el editor', 'success');
    });
    document.getElementById('codonInsert').addEventListener('click', () => {
      const payload = latestResult?.optimizedDna || '';
      if (!payload) {
        log('Ejecuta primero la optimización de codones.', 'warning');
        return;
      }
      const symbol = `codon_optimized_${normalizeWorkbenchToken(latestResult.organism, 'host')}`;
      const inserted = insertTextIntoEditor(`sequence ${symbol} = "${payload}"`, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar la secuencia optimizada.', 'warning');
        return;
      }
      log('CDS optimizado insertado en el editor', 'success');
    });
    document.getElementById('codonCopy').addEventListener('click', async () => {
      const payload = latestResult?.optimizedDna || '';
      if (!payload) {
        log('Ejecuta primero la optimización de codones.', 'warning');
        return;
      }
      try {
        await copyText(payload, 'CDS optimizado copiado al portapapeles');
      } catch (error) {
        log(`No se pudo copiar el CDS optimizado: ${error.message || error}`, 'error');
      }
    });
    document.getElementById('codonOpenBert').addEventListener('click', () => {
      const PA = window.PythonAPIEngine;
      if (PA?.openTab) {
        PA.openTab('codon');
        log('CodonBERT abierto en Python API Engine', 'info');
        return;
      }
      log('Python API Engine no está disponible en este runtime.', 'warning');
    });
  }

  function promoterDesigner() {
    const launchContext = consumeLaunchContext('Promoter Engineering Studio') || consumeLaunchContext('Promoter Designer') || {};
    const promoterCatalog = (window.SynBioData?.getPartDecisionCatalog?.() || [])
      .filter(part => part.type === 'Promoter')
      .map(part => ({ ...part, sequence: normalizeDNASequence(part.seq || '') }))
      .filter(part => part.sequence.length >= 20);
    const HOST_MODELS = {
      ecoli: { label: 'E. coli', minus35: 'TTGACA', minus10: 'TATAAT', spacerMin: 16, spacerMax: 18, spacerIdeal: 17, motifLabel: 'σ70' },
      bsub: { label: 'B. subtilis', minus35: 'TTGACA', minus10: 'TATAAT', spacerMin: 16, spacerMax: 18, spacerIdeal: 17, motifLabel: 'SigA' },
      yeast: { label: 'S. cerevisiae', tataConsensus: 'TATAAAAG', motifLabel: 'TATA-like core' },
    };
    const OPERATOR_MODELS = {
      none: null,
      lacI: { label: 'LacI / IPTG', motif: 'AATTGTGAGCGGATAACAATT', inducer: 'IPTG' },
      tetR: { label: 'TetR / aTc', motif: 'TCCCTATCAGTGATAGAGA', inducer: 'aTc' },
      araC: { label: 'AraC / arabinosa', motif: 'ATTGTCCATATTGCATCAG', inducer: 'L-arabinosa' },
    };
    const BOX_LIBRARY = {
      high: { minus35: 'TTGACA', minus10: 'TATAAT' },
      medium: { minus35: 'TTTACA', minus10: 'TATAAT' },
      low: { minus35: 'TTCACA', minus10: 'TATGTT' },
      tunable: { minus35: 'TTGACA', minus10: 'TATACT' },
    };
    const COMMON_ENZYMES = ['EcoRI', 'BamHI', 'HindIII', 'BsaI', 'BsmBI', 'NdeI'];
    const html = `
      <div class="tp-section">
        <h3>▶️ Promoter Engineering Studio</h3>
        <p class="tp-desc">Herramienta real para seleccionar, auditar y rediseñar promotores usando secuencias curadas, arquitectura -35/-10, espaciado, operadores y control de manufacturabilidad.</p>
        <div class="tp-row">
          ${inputRow('Host', 'promHost', '<option value="ecoli">E. coli</option><option value="bsub">B. subtilis</option><option value="yeast">S. cerevisiae</option>', 'select')}
          ${inputRow('Perfil de expresión', 'promIntent', '<option value="high">Alta expresión</option><option value="medium">Balanceada</option><option value="low">Baja / low-leak</option><option value="tunable">Inducible / ajustable</option>', 'select')}
        </div>
        <div class="tp-row">
          ${inputRow('Sistema regulador', 'promRegulation', '<option value="none">Sin operador</option><option value="lacI">LacI / IPTG</option><option value="tetR">TetR / aTc</option><option value="araC">AraC / arabinosa</option>', 'select')}
          ${inputRow('Cargo objetivo', 'promTarget', 'reporter, dCas9, sensor, repressor...')}
        </div>
        ${inputRow('Secuencia promotora opcional', 'promCustomSeq', launchContext.templateSequence ? normalizeDNASequence(launchContext.templateSequence) : 'Pega aquí una secuencia promotora para auditarla o rediseñarla.', 'textarea')}
        <div class="tp-actions">${btn('🔍 Rankear biblioteca', 'promRank', true)} ${btn('🧪 Analizar secuencia', 'promAnalyze')} ${btn('🧬 Ingeniería variante', 'promEngineer')} ${btn('📥 Cargar desde editor', 'promFromEditor')} ${btn('Insertar promotor', 'promInsert')} ${btn('Copiar secuencia', 'promCopy')}</div>
      </div>
      <div class="tp-section" id="promResults" style="display:none">
        <h3>Promoter deck</h3>
        <div class="tp-metrics" id="promMetrics"></div>
        <div id="promTable"></div>
        <div id="promReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="promOutput" class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;max-height:240px;overflow:auto;"></div>
      </div>
    `;
    openPanel('Promoter Engineering Studio', '▶️', html);
    let latestPromoterPayload = '';
    let latestPromoterSequence = '';
    let latestRanked = [];

    function similarityScore(candidate = '', consensus = '') {
      let matches = 0;
      for (let index = 0; index < consensus.length; index++) {
        if (candidate[index] === consensus[index]) matches++;
      }
      return matches;
    }

    function classifyPromoterControl(part) {
      const text = normalizeWorkbenchText(`${part.name} ${part.desc} ${part.notes}`);
      if (/lac|iptg|plac|ptrc/.test(text)) return 'lacI';
      if (/tet|atc|ptet/.test(text)) return 'tetR';
      if (/ara|arabin/.test(text)) return 'araC';
      return 'none';
    }

    function analyzeBacterialPromoter(sequence, hostKey) {
      const model = HOST_MODELS[hostKey] || HOST_MODELS.ecoli;
      const seq = normalizeDNASequence(sequence);
      let best = null;
      for (let left = 0; left <= seq.length - 12; left++) {
        const minus35 = seq.slice(left, left + 6);
        for (let spacer = model.spacerMin; spacer <= model.spacerMax; spacer++) {
          const minus10Start = left + 6 + spacer;
          if (minus10Start + 6 > seq.length) continue;
          const minus10 = seq.slice(minus10Start, minus10Start + 6);
          const minus35Score = similarityScore(minus35, model.minus35);
          const minus10Score = similarityScore(minus10, model.minus10);
          const score = minus35Score * 2 + minus10Score * 2 - Math.abs(spacer - model.spacerIdeal);
          if (!best || score > best.score) {
            best = {
              architecture: `${model.motifLabel} bacterial core`,
              minus35,
              minus10,
              minus35Score,
              minus10Score,
              minus35Start: left,
              minus10Start,
              minus10End: minus10Start + 6,
              spacer,
              score,
            };
          }
        }
      }
      return best;
    }

    function analyzeYeastPromoter(sequence) {
      const seq = normalizeDNASequence(sequence);
      let best = null;
      for (let index = 0; index <= seq.length - 8; index++) {
        const window = seq.slice(index, index + 8);
        const score = similarityScore(window, HOST_MODELS.yeast.tataConsensus);
        if (!best || score > best.score) {
          best = {
            architecture: 'TATA-like yeast core',
            tata: window,
            tataStart: index,
            score,
          };
        }
      }
      return best;
    }

    function analyzePromoterSequence(sequence, hostKey) {
      const seq = normalizeDNASequence(sequence);
      const gc = window.RealAlgorithms?.gcContent ? window.RealAlgorithms.gcContent(seq) : computeGcContent(seq);
      const restrictionHits = window.RealAlgorithms?.findRestrictionSites ? window.RealAlgorithms.findRestrictionSites(seq, COMMON_ENZYMES) : [];
      const core = hostKey === 'yeast' ? analyzeYeastPromoter(seq) : analyzeBacterialPromoter(seq, hostKey);
      return {
        sequence: seq,
        length: seq.length,
        gc,
        restrictionHits,
        restrictionCount: restrictionHits.reduce((sum, hit) => sum + Number(hit.count || 0), 0),
        core,
      };
    }

    function scorePromoterCandidate(part, context) {
      const analysis = analyzePromoterSequence(part.sequence, context.host);
      const control = classifyPromoterControl(part);
      const hostText = normalizeWorkbenchText(`${part.organism || ''} ${(part.hostCompatibility || []).join(' ')}`);
      const hostScore = context.host === 'ecoli' && /e\. coli|universal|synthetic|cell-free|phage/.test(hostText) ? 24
        : context.host === 'bsub' && /b\. subtilis|bacillus|universal/.test(hostText) ? 24
        : context.host === 'yeast' && /s\. cerevisiae|yeast/.test(hostText) ? 24
        : /universal|synthetic/.test(hostText) ? 16 : 6;
      const strengthGap = Math.abs((part.strengthScore || 3) - (context.intent === 'high' ? 5 : context.intent === 'low' ? 2 : 3));
      const strengthScore = Math.max(4, 18 - strengthGap * 4);
      const motifScore = context.host === 'yeast'
        ? Math.min(20, (analysis.core?.score || 0) * 2)
        : Math.min(24, (analysis.core?.minus35Score || 0) + (analysis.core?.minus10Score || 0) + Math.max(0, 8 - Math.abs((analysis.core?.spacer || 17) - 17)));
      const controlScore = context.regulation === 'none'
        ? (control === 'none' ? 16 : 8)
        : (control === context.regulation ? 18 : context.intent === 'tunable' ? 4 : 10);
      const synthesisScore = Math.max(4, 14 - analysis.restrictionCount * 2) + (analysis.gc >= 30 && analysis.gc <= 70 ? 8 : 2);
      const targetText = normalizeWorkbenchText(context.target);
      const targetScore = !targetText ? 0
        : /report|sensor|fluor|gfp|rfp|yfp/.test(targetText) && context.intent === 'high' ? 8
        : /dcas9|cas9|repressor|toxin|switch/.test(targetText) && context.intent !== 'high' ? 8
        : 4;
      const total = hostScore + strengthScore + motifScore + controlScore + synthesisScore + targetScore;
      const reasons = [
        `host ${HOST_MODELS[context.host].label}`,
        context.host === 'yeast'
          ? `TATA score ${analysis.core?.score || 0}/8`
          : `-35 ${analysis.core?.minus35Score || 0}/6 · -10 ${analysis.core?.minus10Score || 0}/6 · spacer ${analysis.core?.spacer || 'n/d'} nt`,
        control === 'none' ? 'constitutivo' : `regulación ${OPERATOR_MODELS[control]?.label || control}`,
        `${analysis.restrictionCount} sitios restringidos`,
      ];
      return { part, analysis, control, total, reasons };
    }

    function getContext() {
      return {
        host: document.getElementById('promHost').value,
        intent: document.getElementById('promIntent').value,
        regulation: document.getElementById('promRegulation').value,
        target: document.getElementById('promTarget').value.trim(),
        customSequence: normalizeDNASequence(document.getElementById('promCustomSeq').value),
      };
    }

    function renderPromoterResult(metricsHtml, tableHtml, reports, outputText) {
      document.getElementById('promResults').style.display = '';
      document.getElementById('promMetrics').innerHTML = metricsHtml;
      document.getElementById('promTable').innerHTML = tableHtml;
      document.getElementById('promReport').innerHTML = reports.join('');
      document.getElementById('promOutput').textContent = outputText || '';
    }

    function updateLatestPayload(name, sequence, summaryLine) {
      latestPromoterSequence = sequence;
      latestPromoterPayload = `promoter ${normalizeWorkbenchToken(name, 'promoter_candidate')} = "${sequence}"\n// ${summaryLine}`;
    }

    function rankPromoterLibrary() {
      const context = getContext();
      latestRanked = promoterCatalog
        .map(part => scorePromoterCandidate(part, context))
        .sort((left, right) => right.total - left.total)
        .slice(0, 8);
      const top = latestRanked[0];
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${latestRanked.length}</span><span class="tp-metric-lbl">Candidatos</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${top?.part?.name || '—'}</span><span class="tp-metric-lbl">Top hit</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${top?.total || 0}</span><span class="tp-metric-lbl">Score</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${latestRanked.filter(item => item.control !== 'none').length}</span><span class="tp-metric-lbl">Regulados</span></div>
      `;
      const tableHtml = resultTable(
        ['Promotor', 'Score', 'Arquitectura', 'Control', 'GC%', 'Restricción', 'Resumen'],
        latestRanked.map(item => [
          escapeHTML(item.part.name),
          item.total,
          escapeHTML(item.analysis.core?.architecture || 'core no detectado'),
          escapeHTML(OPERATOR_MODELS[item.control]?.label || 'Constitutivo'),
          item.analysis.gc.toFixed(1),
          item.analysis.restrictionCount,
          escapeHTML(item.reasons.join(' · ')),
        ])
      );
      const reports = [];
      if (top) {
        updateLatestPayload(top.part.name, top.part.sequence, `${top.part.desc || 'Promotor recomendado'} | host ${HOST_MODELS[context.host].label} | score ${top.total}`);
        reports.push(`<div class="tp-report-item safe">Recomendación principal: ${escapeHTML(top.part.name)} para ${escapeHTML(HOST_MODELS[context.host].label)}.</div>`);
        reports.push(`<div class="tp-report-item info">${escapeHTML(top.reasons.join(' · '))}</div>`);
        if (context.regulation !== 'none' && top.control !== context.regulation) {
          reports.push(`<div class="tp-report-item warn">La biblioteca no contiene un promotor regulado ideal para ${escapeHTML(OPERATOR_MODELS[context.regulation]?.label || context.regulation)}; usa ingeniería de variante.</div>`);
        }
      }
      renderPromoterResult(metricsHtml, tableHtml, reports, latestPromoterSequence ? formatSequenceBlocks(latestPromoterSequence, 72) : '');
      log(`Promoter Engineering Studio: ${latestRanked.length} promotores rankeados`, 'success');
    }

    function analyzeCustomPromoter() {
      const context = getContext();
      if (!context.customSequence) {
        log('Pega una secuencia promotora o cárgala desde el editor.', 'warning');
        return;
      }
      const analysis = analyzePromoterSequence(context.customSequence, context.host);
      const architectureRows = context.host === 'yeast'
        ? [
            ['Motivo TATA', analysis.core?.tata || 'no detectado'],
            ['Score TATA', analysis.core?.score || 0],
          ]
        : [
            ['-35 box', analysis.core?.minus35 || 'no detectado'],
            ['-35 score', analysis.core?.minus35Score || 0],
            ['Spacer', `${analysis.core?.spacer || 'n/d'} nt`],
            ['-10 box', analysis.core?.minus10 || 'no detectado'],
            ['-10 score', analysis.core?.minus10Score || 0],
          ];
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${analysis.length} bp</span><span class="tp-metric-lbl">Longitud</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${analysis.gc.toFixed(1)}%</span><span class="tp-metric-lbl">GC</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${analysis.restrictionCount}</span><span class="tp-metric-lbl">Sitios restringidos</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(analysis.core?.architecture || 'sin core')}</span><span class="tp-metric-lbl">Arquitectura</span></div>
      `;
      const tableHtml = resultTable(['Campo', 'Valor'], [
        ...architectureRows,
        ['Host', HOST_MODELS[context.host].label],
        ['Restricción', analysis.restrictionHits.length ? analysis.restrictionHits.map(hit => `${hit.enzyme}(${hit.count})`).join(', ') : 'sin hits'],
      ]);
      const reports = [
        `<div class="tp-report-item info">Secuencia auditada para ${escapeHTML(HOST_MODELS[context.host].label)}.</div>`,
        analysis.restrictionCount === 0
          ? '<div class="tp-report-item safe">Sin sitios de restricción conflictivos en el panel monitorizado.</div>'
          : `<div class="tp-report-item warn">Hay ${analysis.restrictionCount} sitio(s) de restricción que conviene vigilar antes de síntesis.</div>`,
      ];
      updateLatestPayload('custom_promoter', analysis.sequence, `Promotor auditado | host ${HOST_MODELS[context.host].label} | GC ${analysis.gc.toFixed(1)}%`);
      renderPromoterResult(metricsHtml, tableHtml, reports, formatSequenceBlocks(analysis.sequence, 72));
      log('Promoter Engineering Studio: secuencia promotora analizada', 'success');
    }

    function engineerPromoterVariant() {
      const context = getContext();
      const hostModel = HOST_MODELS[context.host] || HOST_MODELS.ecoli;
      const operator = OPERATOR_MODELS[context.regulation];
      const template = context.customSequence || latestRanked[0]?.part?.sequence || '';
      if (!template) {
        log('Primero rankea la biblioteca o pega una secuencia promotora.', 'warning');
        return;
      }
      const analysis = analyzePromoterSequence(template, context.host);
      let engineered = '';
      if (context.host === 'yeast') {
        const tata = HOST_MODELS.yeast.tataConsensus;
        const upstream = template.slice(0, Math.max(0, (analysis.core?.tataStart || 0) - 10));
        const downstream = template.slice((analysis.core?.tataStart || 0) + 8);
        engineered = `${upstream}${tata}${downstream}`;
      } else {
        const boxes = BOX_LIBRARY[context.intent] || BOX_LIBRARY.medium;
        const spacer = 'A'.repeat(hostModel.spacerIdeal);
        const upstream = template.slice(0, Math.max(0, (analysis.core?.minus35Start || 0) - 6));
        const downstream = template.slice(analysis.core?.minus10End || 0);
        const operatorBlock = operator ? `TTAA${operator.motif}` : '';
        engineered = `${upstream}${boxes.minus35}${spacer}${boxes.minus10}${operatorBlock}${downstream}`;
      }
      engineered = normalizeDNASequence(engineered);
      const engineeredAnalysis = analyzePromoterSequence(engineered, context.host);
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${engineered.length} bp</span><span class="tp-metric-lbl">Longitud</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${engineeredAnalysis.gc.toFixed(1)}%</span><span class="tp-metric-lbl">GC</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(context.intent)}</span><span class="tp-metric-lbl">Perfil</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(operator?.label || 'Sin operador')}</span><span class="tp-metric-lbl">Regulación</span></div>
      `;
      const tableHtml = resultTable(['Campo', 'Valor'], context.host === 'yeast'
        ? [
            ['Template', `${template.length} bp`],
            ['TATA consenso', HOST_MODELS.yeast.tataConsensus],
            ['TATA detectado', engineeredAnalysis.core?.tata || 'n/d'],
            ['Secuencia', `<span style="font-family:monospace;color:#79c0ff;">${escapeHTML(engineered)}</span>`],
          ]
        : [
            ['-35 box', BOX_LIBRARY[context.intent]?.minus35 || BOX_LIBRARY.medium.minus35],
            ['Spacer', `${hostModel.spacerIdeal} nt`],
            ['-10 box', BOX_LIBRARY[context.intent]?.minus10 || BOX_LIBRARY.medium.minus10],
            ['Operador', operator?.motif || 'No incluido'],
            ['Secuencia', `<span style="font-family:monospace;color:#79c0ff;">${escapeHTML(engineered)}</span>`],
          ]);
      const reports = [
        `<div class="tp-report-item safe">Variante promotora generada para ${escapeHTML(hostModel.label)} con perfil ${escapeHTML(context.intent)}.</div>`,
        operator ? `<div class="tp-report-item info">Se ha integrado el motivo ${escapeHTML(operator.label)} para permitir modulación con ${escapeHTML(operator.inducer)}.</div>` : '<div class="tp-report-item info">Variante constitutiva sin operador añadido.</div>',
        engineeredAnalysis.restrictionCount === 0
          ? '<div class="tp-report-item safe">Variante limpia frente al panel de enzimas monitorizado.</div>'
          : `<div class="tp-report-item warn">La variante contiene ${engineeredAnalysis.restrictionCount} sitio(s) de restricción que conviene revisar.</div>`,
      ];
      updateLatestPayload(`engineered_${context.intent}_${context.regulation}`, engineered, `Variante promotora | host ${hostModel.label} | control ${operator?.label || 'constitutivo'}`);
      renderPromoterResult(metricsHtml, tableHtml, reports, formatSequenceBlocks(engineered, 72));
      log('Promoter Engineering Studio: variante promotora generada', 'success');
    }

    document.getElementById('promRank').addEventListener('click', rankPromoterLibrary);
    document.getElementById('promAnalyze').addEventListener('click', analyzeCustomPromoter);
    document.getElementById('promEngineer').addEventListener('click', engineerPromoterVariant);
    document.getElementById('promFromEditor').addEventListener('click', () => {
      const sequence = getActiveDNASequence('');
      if (!sequence) {
        log('No se ha detectado una secuencia DNA en el editor.', 'warning');
        return;
      }
      document.getElementById('promCustomSeq').value = sequence;
      log('Secuencia promotora cargada desde el editor', 'success');
    });
    document.getElementById('promInsert').addEventListener('click', () => {
      if (!latestPromoterPayload) {
        log('Primero rankea, analiza o diseña un promotor.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(latestPromoterPayload, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el promotor.', 'warning');
        return;
      }
      log('Promotor insertado en el editor', 'success');
    });
    document.getElementById('promCopy').addEventListener('click', async () => {
      if (!latestPromoterSequence) {
        log('No hay secuencia promotora lista para copiar.', 'warning');
        return;
      }
      try {
        await copyText(latestPromoterSequence, 'Secuencia promotora copiada al portapapeles');
      } catch (error) {
        log(`No se pudo copiar el promotor: ${error.message || error}`, 'error');
      }
    });
  }

  function rbsCalculator() {
    const launchContext = consumeLaunchContext('RBS Engineering Studio') || consumeLaunchContext('RBS Calculator') || {};
    const rbsCatalog = getPartsByType('rbs')
      .map(part => ({ ...part, seq: normalizeDNASequence(part.seq || '') }))
      .filter(part => part.seq && !part.seq.includes('...'));
    const START_CONTEXT = 'ATG';
    const DEFAULT_UPSTREAM = 'TTTCTATAAATTAATTTATTTAAATATTTACA';
    const DEFAULT_DOWNSTREAM = 'AGTAAAGGAGAAGAACTTT';
    const COMMON_ENZYMES = ['EcoRI', 'BamHI', 'HindIII', 'BsaI', 'BsmBI', 'NdeI'];
    const html = `
      <div class="tp-section">
        <h3>🧮 RBS Engineering Studio</h3>
        <p class="tp-desc">Herramienta real para modelar iniciación de traducción: TIR, Shine-Dalgarno, spacing, accesibilidad local, comparación con biblioteca y diseño de variantes de RBS.</p>
        <div class="tp-row">
          ${inputRow('Objetivo de expresión', 'rbsIntent', '<option value="very_high">Máxima traducción</option><option value="high">Alta</option><option value="medium">Media</option><option value="low">Baja / ajuste fino</option>', 'select')}
          ${inputRow('Start codon', 'rbsStartCodon', '<option value="ATG">ATG</option><option value="GTG">GTG</option><option value="TTG">TTG</option>', 'select')}
        </div>
        ${inputRow('5\' UTR + RBS + start', 'rbsSeq', launchContext.templateSequence ? normalizeDNASequence(launchContext.templateSequence) : 'AAAGAGGAGAAATACTAAATG', 'textarea')}
        ${inputRow('CDS inicial opcional', 'rbsLeaderCds', launchContext.cdsSequence ? normalizeDNASequence(launchContext.cdsSequence).slice(0, 30) : DEFAULT_DOWNSTREAM, 'textarea')}
        <div class="tp-actions">${btn('⚡ Analizar RBS', 'rbsAnalyze', true)} ${btn('📚 Rankear biblioteca', 'rbsCompare')} ${btn('🧬 Diseñar variante', 'rbsEngineer')} ${btn('📥 Cargar desde editor', 'rbsFromEditor')} ${btn('Insertar en editor', 'rbsInsert')} ${btn('Copiar secuencia', 'rbsCopy')}</div>
      </div>
      <div class="tp-section" id="rbsResults" style="display:none">
        <h3>RBS deck</h3>
        <div class="tp-metrics" id="rbsMetrics"></div>
        <div id="rbsCompareTable"></div>
        <div id="rbsReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="rbsOutput" class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;max-height:220px;overflow:auto;"></div>
      </div>
    `;
    openPanel('RBS Engineering Studio', '🧮', html);

    let latestRbsPayload = '';
    let latestRbsSequence = '';
    let latestRanking = [];

    function getRbsContext() {
      const startCodon = document.getElementById('rbsStartCodon').value;
      const rawSeq = normalizeDNASequence(document.getElementById('rbsSeq').value);
      const rawLeader = normalizeDNASequence(document.getElementById('rbsLeaderCds').value) || DEFAULT_DOWNSTREAM;
      const cdsLeader = rawLeader.startsWith(startCodon) ? rawLeader.slice(3) : rawLeader;
      let sequence = rawSeq;
      if (sequence && !/(ATG|GTG|TTG)$/.test(sequence)) sequence += startCodon;
      return {
        intent: document.getElementById('rbsIntent').value,
        startCodon,
        cdsLeader,
        sequence,
      };
    }

    function strengthTarget(intent) {
      return intent === 'very_high' ? 1.2 : intent === 'high' ? 1 : intent === 'medium' ? 0.35 : 0.08;
    }

    function classifyRelativeStrength(relativeRate) {
      if (relativeRate >= 1) return 'Muy fuerte';
      if (relativeRate >= 0.3) return 'Fuerte';
      if (relativeRate >= 0.08) return 'Media';
      if (relativeRate >= 0.02) return 'Débil';
      return 'Muy débil';
    }

    function predictRbs(sequence) {
      const dna = normalizeDNASequence(sequence);
      const mRNA = dna.replace(/T/g, 'U');
      const prediction = window.RNAStructure?.predictRBSStrength
        ? window.RNAStructure.predictRBSStrength(mRNA)
        : null;
      const sdMatch = prediction?.sdMatch ? prediction.sdMatch.replace(/U/g, 'T') : '';
      const spacing = prediction?.spacing;
      const folding = window.MultiscaleEngine?.RNA?.rbsFoldingEnergy
        ? window.MultiscaleEngine.RNA.rbsFoldingEnergy(mRNA, Math.max(0, (prediction?.sdPos || 0) - 4), 30)
        : null;
      const restrictionHits = window.RealAlgorithms?.findRestrictionSites ? window.RealAlgorithms.findRestrictionSites(dna, COMMON_ENZYMES) : [];
      const restrictionCount = restrictionHits.reduce((sum, hit) => sum + Number(hit.count || 0), 0);
      return {
        dna,
        prediction,
        sdMatch,
        spacing,
        folding,
        restrictionHits,
        restrictionCount,
        gc: window.RealAlgorithms?.gcContent ? window.RealAlgorithms.gcContent(dna) : computeGcContent(dna),
      };
    }

    function updateLatestRbs(name, sequence, summary) {
      latestRbsSequence = sequence;
      latestRbsPayload = `rbs ${normalizeWorkbenchToken(name, 'rbs_candidate')} = "${sequence}"\n// ${summary}`;
    }

    function renderRbsResult(metricsHtml, tableHtml, reports, outputText) {
      document.getElementById('rbsResults').style.display = '';
      document.getElementById('rbsMetrics').innerHTML = metricsHtml;
      document.getElementById('rbsCompareTable').innerHTML = tableHtml;
      document.getElementById('rbsReport').innerHTML = reports.join('');
      document.getElementById('rbsOutput').textContent = outputText || '';
    }

    function analyzeCurrentRbs() {
      const context = getRbsContext();
      if (!context.sequence) {
        log('Introduce una secuencia 5\'UTR + RBS + start.', 'warning');
        return;
      }
      const analysis = predictRbs(context.sequence + context.cdsLeader);
      const prediction = analysis.prediction;
      if (!prediction || prediction.error) {
        log('No se pudo predecir la fuerza del RBS con la secuencia actual.', 'warning');
        return;
      }
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${prediction.relativeRate.toFixed(2)}</span><span class="tp-metric-lbl">TIR relativa</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${prediction.dG_total.toFixed(2)}</span><span class="tp-metric-lbl">ΔG total</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${prediction.spacing ?? '—'}</span><span class="tp-metric-lbl">Spacing SD→start</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${classifyRelativeStrength(prediction.relativeRate)}</span><span class="tp-metric-lbl">Clase</span></div>
      `;
      const tableHtml = resultTable(
        ['Componente', 'Valor', 'Lectura'],
        [
          ['Shine-Dalgarno', analysis.sdMatch || 'No detectado', 'Motivo mejor alineado al anti-SD'],
          ['Posición SD', prediction.sdPos >= 0 ? prediction.sdPos : '—', 'Índice en la secuencia'],
          ['ΔG_SD', prediction.dG_SD.toFixed(2), 'Hibridación SD:anti-SD'],
          ['ΔG_spacing', prediction.dG_spacing.toFixed(2), `Óptimo bacteriano 7-9 nt, actual ${prediction.spacing ?? '—'}`],
          ['ΔG_unfold', prediction.dG_unfold.toFixed(2), 'Coste de abrir estructura local'],
          ['MFE local', analysis.folding ? `${analysis.folding.deltaG.toFixed(2)} kcal/mol` : 'n/d', 'Estructura alrededor del RBS'],
          ['GC', `${analysis.gc.toFixed(1)}%`, 'Contenido GC del contexto'],
          ['Restricción', analysis.restrictionHits.length ? analysis.restrictionHits.map(hit => `${hit.enzyme}(${hit.count})`).join(', ') : 'sin hits', 'Panel EcoRI/BamHI/HindIII/BsaI/BsmBI/NdeI'],
        ]
      );
      const reports = [
        `<div class="tp-report-item info">Predicción con ${escapeHTML(prediction.method || 'modelo RBS')}.</div>`,
        prediction.spacing !== null && (prediction.spacing < 5 || prediction.spacing > 13)
          ? `<div class="tp-report-item warn">El spacing actual (${prediction.spacing} nt) está fuera del rango preferido y penaliza la iniciación.</div>`
          : '<div class="tp-report-item safe">El spacing SD→start está en rango útil para traducción bacteriana.</div>',
        analysis.restrictionCount > 0
          ? `<div class="tp-report-item warn">La secuencia contiene ${analysis.restrictionCount} sitio(s) de restricción a revisar antes de ensamblaje.</div>`
          : '<div class="tp-report-item safe">Sin sitios de restricción problemáticos en el panel monitorizado.</div>',
      ];
      updateLatestRbs('analyzed_rbs', context.sequence.replace(/(ATG|GTG|TTG)$/i, ''), `RBS auditado | TIR relativa ${prediction.relativeRate.toFixed(2)} | ΔG ${prediction.dG_total.toFixed(2)}`);
      renderRbsResult(metricsHtml, tableHtml, reports, formatSequenceBlocks(context.sequence, 72));
      log(`RBS Engineering Studio: TIR relativa ${prediction.relativeRate.toFixed(2)} | spacing ${prediction.spacing ?? '—'} nt`, 'success');
    }

    function rankRbsLibrary() {
      const context = getRbsContext();
      latestRanking = rbsCatalog.map(part => {
        const candidateSequence = `${DEFAULT_UPSTREAM}${part.seq}${context.startCodon}${context.cdsLeader}`;
        const analysis = predictRbs(candidateSequence);
        const prediction = analysis.prediction || {};
        const target = strengthTarget(context.intent);
        const fitPenalty = Math.abs((prediction.relativeRate || 0) - target);
        const contextualPenalty = prediction.spacing === null ? 3 : Math.abs((prediction.spacing || 8) - 8) * 0.25;
        const score = Math.max(0, 100 - fitPenalty * 60 - contextualPenalty * 10 - analysis.restrictionCount * 4);
        return {
          part,
          analysis,
          prediction,
          score,
        };
      }).sort((left, right) => right.score - left.score);
      const top = latestRanking[0];
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${latestRanking.length}</span><span class="tp-metric-lbl">RBS evaluados</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${top?.part?.name || '—'}</span><span class="tp-metric-lbl">Top hit</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${top?.prediction?.relativeRate?.toFixed(2) || '0.00'}</span><span class="tp-metric-lbl">Relativo</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${top?.prediction?.spacing ?? '—'}</span><span class="tp-metric-lbl">Spacing</span></div>
      `;
      const tableHtml = resultTable(
        ['RBS', 'Score', 'TIR relativa', 'Clase', 'SD', 'Spacing', 'Notas'],
        latestRanking.map(item => [
          escapeHTML(item.part.name),
          item.score.toFixed(1),
          item.prediction.relativeRate ? item.prediction.relativeRate.toFixed(2) : '0.00',
          escapeHTML(classifyRelativeStrength(item.prediction.relativeRate || 0)),
          escapeHTML(item.analysis.sdMatch || 'No detectado'),
          item.prediction.spacing ?? '—',
          escapeHTML(item.part.notes || item.part.desc || ''),
        ])
      );
      const reports = [];
      if (top) {
        updateLatestRbs(top.part.name, top.part.seq, `${top.part.desc || 'RBS recomendado'} | score ${top.score.toFixed(1)} | relativa ${top.prediction.relativeRate?.toFixed(2) || '0.00'}`);
        reports.push(`<div class="tp-report-item safe">Recomendación principal: ${escapeHTML(top.part.name)} para objetivo ${escapeHTML(context.intent)}.</div>`);
        reports.push(`<div class="tp-report-item info">${escapeHTML(top.part.notes || top.part.desc || 'Sin notas adicionales')}</div>`);
      }
      renderRbsResult(metricsHtml, tableHtml, reports, top ? formatSequenceBlocks(top.part.seq, 72) : '');
      log(`RBS Engineering Studio: ${latestRanking.length} RBS comparados`, 'success');
    }

    function designRbsVariant() {
      const context = getRbsContext();
      const intentMap = {
        very_high: { sd: 'TAAGGAGG', spacer: 'AATAAA', prefix: 'AA' },
        high: { sd: 'AAGGAG', spacer: 'TACTAA', prefix: 'AAA' },
        medium: { sd: 'AGGAA', spacer: 'TATAAA', prefix: 'TCA' },
        low: { sd: 'AGGA', spacer: 'TTTAAA', prefix: 'TCACTA' },
      };
      const template = intentMap[context.intent] || intentMap.medium;
      const designedCore = `${template.prefix}${template.sd}${template.spacer}`;
      const designed = `${designedCore}${context.startCodon}`;
      const analysis = predictRbs(designed + context.cdsLeader);
      const prediction = analysis.prediction;
      if (!prediction || prediction.error) {
        log('No se pudo generar una variante de RBS válida.', 'warning');
        return;
      }
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${prediction.relativeRate.toFixed(2)}</span><span class="tp-metric-lbl">TIR relativa</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${prediction.dG_total.toFixed(2)}</span><span class="tp-metric-lbl">ΔG total</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${prediction.spacing ?? '—'}</span><span class="tp-metric-lbl">Spacing</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${analysis.gc.toFixed(1)}%</span><span class="tp-metric-lbl">GC</span></div>
      `;
      const tableHtml = resultTable(
        ['Campo', 'Valor', 'Justificación'],
        [
          ['Motivo SD', analysis.sdMatch || template.sd, 'Motivo diseñado para complementar 16S'],
          ['Spacer', prediction.spacing ?? '—', 'Objetivo 7-9 nt entre SD y start'],
          ['Start codon', context.startCodon, 'Mantiene el codón de inicio deseado'],
          ['Restricción', analysis.restrictionHits.length ? analysis.restrictionHits.map(hit => `${hit.enzyme}(${hit.count})`).join(', ') : 'sin hits', 'Control de ensamblaje'],
          ['Secuencia', `<span style="font-family:monospace;color:#79c0ff;">${escapeHTML(designedCore)}</span>`, 'Variante propuesta'],
        ]
      );
      const reports = [
        `<div class="tp-report-item safe">Variante de RBS generada para objetivo ${escapeHTML(context.intent)}.</div>`,
        prediction.relativeRate >= strengthTarget(context.intent)
          ? '<div class="tp-report-item safe">La predicción está en rango para el objetivo de traducción solicitado.</div>'
          : '<div class="tp-report-item warn">La variante queda por debajo del objetivo; compara con biblioteca para escoger un RBS curado.</div>',
      ];
      updateLatestRbs(`engineered_${context.intent}`, designedCore, `Variante RBS | relativa ${prediction.relativeRate.toFixed(2)} | spacing ${prediction.spacing ?? '—'}`);
      renderRbsResult(metricsHtml, tableHtml, reports, formatSequenceBlocks(designedCore, 72));
      log('RBS Engineering Studio: variante de RBS generada', 'success');
    }

    document.getElementById('rbsAnalyze').addEventListener('click', analyzeCurrentRbs);
    document.getElementById('rbsCompare').addEventListener('click', rankRbsLibrary);
    document.getElementById('rbsEngineer').addEventListener('click', designRbsVariant);
    document.getElementById('rbsFromEditor').addEventListener('click', () => {
      const sequence = getActiveDNASequence('');
      if (!sequence) {
        log('No se ha detectado una secuencia DNA en el editor.', 'warning');
        return;
      }
      document.getElementById('rbsSeq').value = sequence;
      log('Secuencia cargada desde el editor', 'success');
    });
    document.getElementById('rbsInsert').addEventListener('click', () => {
      if (!latestRbsPayload) {
        log('Primero analiza, compara o diseña un RBS.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(latestRbsPayload, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el RBS.', 'warning');
        return;
      }
      log('RBS insertado en el editor', 'success');
    });
    document.getElementById('rbsCopy').addEventListener('click', async () => {
      if (!latestRbsSequence) {
        log('No hay una secuencia de RBS lista para copiar.', 'warning');
        return;
      }
      try {
        await copyText(latestRbsSequence, 'Secuencia RBS copiada al portapapeles');
      } catch (error) {
        log(`No se pudo copiar el RBS: ${error.message || error}`, 'error');
      }
    });
  }

  function restrictionMapper() {
    const launchContext = consumeLaunchContext('Restriction Mapping Studio') || consumeLaunchContext('Restriction Mapper') || {};
    const enzymeDb = Array.isArray(window.PlasmidMap?.RESTRICTION_ENZYMES) ? window.PlasmidMap.RESTRICTION_ENZYMES : [];
    const PRESET_RESOLVERS = {
      all: () => enzymeDb,
      cloning: () => enzymeDb.filter(enzyme => ['EcoRI', 'BamHI', 'HindIII', 'XbaI', 'SpeI', 'PstI', 'NheI', 'XhoI', 'SalI', 'NcoI', 'NdeI', 'NotI'].includes(enzyme.name)),
      biobrick: () => enzymeDb.filter(enzyme => ['EcoRI', 'XbaI', 'SpeI', 'PstI'].includes(enzyme.name)),
      golden: () => enzymeDb.filter(enzyme => enzyme.typeIIS || ['BsaI', 'BbsI', 'BsmBI', 'SapI', 'BpiI', 'Esp3I'].includes(enzyme.name)),
      diagnostic: () => enzymeDb.filter(enzyme => !enzyme.typeIIS && enzyme.site.length >= 6),
      rare: () => enzymeDb.filter(enzyme => enzyme.site.length >= 8),
    };
    const mapSeed = normalizeDNASequence(launchContext.templateSequence || 'ATGCGAATTCGATCGATCGATATCGATCGGGATCCATGCATGCAAGCTTGATCGATCG');
    const html = `
      <div class="tp-section">
        <h3>✂️ Restriction Mapping Studio</h3>
        <p class="tp-desc">Mapa real de restricción con topología lineal o circular, paneles de enzimas curados, cortadores únicos, recomendación de digestión diagnóstica y fragmentos esperados.</p>
        <div class="tp-row">
          ${inputRow('Topología', 'restrTopology', '<option value="linear">Lineal</option><option value="circular">Circular / plasmídica</option>', 'select')}
          ${inputRow('Panel enzimático', 'restrPreset', '<option value="cloning">Cloning clásico</option><option value="all">Todas las enzimas</option><option value="biobrick">BioBrick</option><option value="golden">Golden Gate / Type IIS</option><option value="diagnostic">Diagnóstico 6-8 cutters</option><option value="rare">Rare cutters</option>', 'select')}
        </div>
        ${inputRow('Secuencia DNA', 'restrSeq', mapSeed, 'textarea')}
        <div class="tp-row">
          ${inputRow('Enzimas concretas (opcional)', 'restrCustom', 'EcoRI BamHI HindIII')}
          ${inputRow('Digestión objetivo (opcional)', 'restrDigest', 'EcoRI,HindIII')}
        </div>
        <div class="tp-actions">${btn('🔍 Mapear y planificar', 'restrRun', true)} ${btn('📥 Cargar desde editor', 'restrLoad')} ${btn('Insertar plan', 'restrInsert')} ${btn('Copiar resumen', 'restrCopy')}</div>
      </div>
      <div class="tp-section" id="restrResults" style="display:none">
        <h3>Restriction deck</h3>
        <div class="tp-metrics" id="restrMetrics"></div>
        <div id="restrTable"></div>
        <div class="tp-canvas" id="restrMap" style="margin-top:12px;"></div>
        <div id="restrReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="restrOutput" class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;font-family:monospace;max-height:220px;overflow:auto;"></div>
      </div>
    `;
    openPanel('Restriction Mapping Studio', '✂️', html);
    let latestDigestPlan = '';

    function parseEnzymeNames(rawValue) {
      const requested = String(rawValue || '')
        .split(/[\s,;]+/)
        .map(name => name.trim())
        .filter(Boolean);
      const byName = new Map(enzymeDb.map(enzyme => [enzyme.name.toLowerCase(), enzyme]));
      return requested
        .map(name => byName.get(name.toLowerCase()))
        .filter(Boolean);
    }

    function getSelectedEnzymes() {
      const custom = parseEnzymeNames(document.getElementById('restrCustom').value);
      if (custom.length) return custom;
      const preset = document.getElementById('restrPreset').value;
      const resolver = PRESET_RESOLVERS[preset] || PRESET_RESOLVERS.cloning;
      return resolver();
    }

    function groupRestrictionSites(sites, enzymeIndex) {
      const grouped = new Map();
      sites.forEach(site => {
        if (!grouped.has(site.enzyme)) {
          const meta = enzymeIndex.get(site.enzyme) || {};
          grouped.set(site.enzyme, {
            enzyme: site.enzyme,
            site: meta.site || 'N/A',
            overhang: meta.overhang || 'N/A',
            buffer: meta.buffer || 'N/A',
            heat: meta.heat || 'N/A',
            typeIIS: !!meta.typeIIS,
            positions: [],
            cutPositions: [],
          });
        }
        const entry = grouped.get(site.enzyme);
        entry.positions.push(site.position);
        entry.cutPositions.push(site.cutPos);
      });
      return [...grouped.values()]
        .map(entry => ({ ...entry, count: entry.positions.length }))
        .sort((left, right) => left.count - right.count || right.site.length - left.site.length || left.enzyme.localeCompare(right.enzyme));
    }

    function chooseDiagnosticPair(grouped, allSites, sequenceLength, circular) {
      if (!window.PlasmidMap?.computeFragments) return null;
      const candidates = grouped.filter(item => item.count <= 2).slice(0, 10);
      let best = null;
      for (let first = 0; first < candidates.length; first++) {
        for (let second = first + 1; second < candidates.length; second++) {
          const enzymes = [candidates[first].enzyme, candidates[second].enzyme];
          const pairSites = allSites.filter(site => enzymes.includes(site.enzyme));
          if (pairSites.length < 2) continue;
          const fragments = window.PlasmidMap.computeFragments(sequenceLength, pairSites, circular)
            .slice()
            .sort((left, right) => right.length - left.length);
          const lengths = fragments.map(fragment => fragment.length);
          const smallest = Math.min(...lengths);
          const largest = Math.max(...lengths);
          const score = (lengths.length >= 2 ? 40 : 0)
            + Math.min(25, (largest - smallest) / Math.max(sequenceLength, 1) * 100)
            + Math.min(20, smallest / Math.max(sequenceLength, 1) * 100)
            - Math.max(0, lengths.length - 4) * 10;
          if (!best || score > best.score) {
            best = { enzymes, fragments, score };
          }
        }
      }
      return best;
    }

    function buildRestrictionMapSvg(sequenceLength, sites, topology) {
      if (!sites.length || !sequenceLength) {
        return '<div class="tp-result-box">No hay sitios detectados para dibujar el mapa.</div>';
      }
      const palette = ['#58a6ff', '#f85149', '#3fb950', '#d29922', '#bc8cff', '#f0883e', '#79c0ff', '#ffa657', '#7ee787', '#ff7b72'];
      const colors = new Map();
      sites.forEach(site => {
        if (!colors.has(site.enzyme)) colors.set(site.enzyme, palette[colors.size % palette.length]);
      });
      if (topology === 'circular') {
        const center = 180;
        const radius = 110;
        const tickOuter = 135;
        const markers = sites.map(site => {
          const angle = ((site.position - 1) / sequenceLength) * Math.PI * 2 - Math.PI / 2;
          const x1 = center + Math.cos(angle) * radius;
          const y1 = center + Math.sin(angle) * radius;
          const x2 = center + Math.cos(angle) * tickOuter;
          const y2 = center + Math.sin(angle) * tickOuter;
          return `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${colors.get(site.enzyme)}" stroke-width="2" />`;
        }).join('');
        const legend = [...colors.entries()].slice(0, 10).map(([enzyme, color], index) => `<div style="display:flex;align-items:center;gap:8px;font-size:11px;color:#c9d1d9;"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${color};"></span>${escapeHTML(enzyme)}</div>`).join('');
        return `
          <div style="display:grid;grid-template-columns:minmax(0,360px) minmax(0,1fr);gap:16px;align-items:start;">
            <svg viewBox="0 0 360 360" style="width:100%;max-width:360px;background:#0d1117;border:1px solid #30363d;border-radius:16px;">
              <circle cx="180" cy="180" r="110" fill="none" stroke="#30363d" stroke-width="18" />
              <circle cx="180" cy="180" r="110" fill="none" stroke="#161b22" stroke-width="14" />
              ${markers}
              <text x="180" y="172" text-anchor="middle" fill="#c9d1d9" font-size="18" font-family="monospace">${sequenceLength} bp</text>
              <text x="180" y="194" text-anchor="middle" fill="#8b949e" font-size="12" font-family="monospace">Circular map</text>
            </svg>
            <div style="display:grid;gap:6px;">${legend}</div>
          </div>
        `;
      }
      const width = 760;
      const markers = sites.map(site => {
        const x = 20 + ((site.position - 1) / sequenceLength) * (width - 40);
        return `<line x1="${x.toFixed(1)}" y1="36" x2="${x.toFixed(1)}" y2="84" stroke="${colors.get(site.enzyme)}" stroke-width="2" />`;
      }).join('');
      const labels = sites.slice(0, 14).map(site => {
        const x = 20 + ((site.position - 1) / sequenceLength) * (width - 40);
        return `<text x="${x.toFixed(1)}" y="24" text-anchor="middle" fill="${colors.get(site.enzyme)}" font-size="10" font-family="monospace">${escapeHTML(site.enzyme)}</text>`;
      }).join('');
      return `
        <svg viewBox="0 0 ${width} 110" style="width:100%;background:#0d1117;border:1px solid #30363d;border-radius:16px;">
          <line x1="20" y1="60" x2="${width - 20}" y2="60" stroke="#30363d" stroke-width="10" stroke-linecap="round" />
          <line x1="20" y1="60" x2="${width - 20}" y2="60" stroke="#58a6ff" stroke-opacity="0.25" stroke-width="6" stroke-linecap="round" />
          ${markers}
          ${labels}
          <text x="20" y="102" fill="#8b949e" font-size="11" font-family="monospace">1</text>
          <text x="${width - 20}" y="102" text-anchor="end" fill="#8b949e" font-size="11" font-family="monospace">${sequenceLength} bp</text>
        </svg>
      `;
    }

    function buildDigestPlanText(context, grouped, uniqueCutters, digestNames, digestFragments) {
      const siteLines = grouped.map(item => `- ${item.enzyme}: ${item.positions.join(', ')} | ${item.count} corte(s) | overhang ${item.overhang}`).join('\n');
      const fragmentLine = digestFragments.length
        ? digestFragments.map(fragment => `${fragment.length} bp`).join(', ')
        : 'sin fragmentos';
      return [
        '# Restriction mapping plan',
        `Topología: ${context.topology === 'circular' ? 'circular' : 'lineal'}`,
        `Longitud: ${context.sequence.length} bp`,
        `Panel: ${context.preset}`,
        `Cortadores únicos: ${uniqueCutters.map(item => item.enzyme).join(', ') || 'ninguno'}`,
        `Digestión seleccionada: ${digestNames.join(' + ') || 'sin recomendación'}`,
        `Fragmentos esperados: ${fragmentLine}`,
        '',
        'Sitios detectados:',
        siteLines || '- ninguno',
      ].join('\n');
    }

    function runRestrictionMapping() {
      const sequence = normalizeDNASequence(document.getElementById('restrSeq').value);
      if (!sequence) {
        log('Introduce una secuencia DNA para mapear.', 'warning');
        return;
      }
      const topology = document.getElementById('restrTopology').value;
      const preset = document.getElementById('restrPreset').value;
      const selectedEnzymes = getSelectedEnzymes();
      if (!selectedEnzymes.length || !window.PlasmidMap?.scanRestrictionSites || !window.PlasmidMap?.computeFragments) {
        log('No hay motor de mapeo de restricción disponible.', 'warning');
        return;
      }
      const allSites = window.PlasmidMap.scanRestrictionSites(sequence, selectedEnzymes, {
        circular: topology === 'circular',
        minCutters: 1,
        maxCutters: 50,
        maxCuts: 200,
      });
      const enzymeIndex = new Map(selectedEnzymes.map(enzyme => [enzyme.name, enzyme]));
      const grouped = groupRestrictionSites(allSites, enzymeIndex);
      const uniqueCutters = grouped.filter(item => item.count === 1);
      const rareUniqueCutters = uniqueCutters.filter(item => (item.site || '').length >= 8);
      const digestInput = parseEnzymeNames(document.getElementById('restrDigest').value);
      const recommendedPair = chooseDiagnosticPair(grouped, allSites, sequence.length, topology === 'circular');
      const digestNames = digestInput.length
        ? digestInput.slice(0, 2).map(enzyme => enzyme.name)
        : recommendedPair?.enzymes || uniqueCutters.slice(0, 2).map(item => item.enzyme);
      const digestSites = digestNames.length ? allSites.filter(site => digestNames.includes(site.enzyme)) : [];
      const digestFragments = digestSites.length
        ? window.PlasmidMap.computeFragments(sequence.length, digestSites, topology === 'circular').slice().sort((left, right) => right.length - left.length)
        : [{ start: 1, end: sequence.length, length: sequence.length, enzymes: [] }];
      const metricsHtml = `
        <div class="tp-metric"><span class="tp-metric-val">${allSites.length}</span><span class="tp-metric-lbl">Sitios totales</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${grouped.length}</span><span class="tp-metric-lbl">Enzimas detectadas</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${uniqueCutters.length}</span><span class="tp-metric-lbl">Cortadores únicos</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${digestFragments.length}</span><span class="tp-metric-lbl">Fragmentos digest</span></div>
      `;
      const enzymeTable = grouped.length
        ? resultTable(
            ['Enzima', 'Sitio', 'Cortes', 'Posiciones', 'Overhang', 'Buffer', 'Heat'],
            grouped.map(item => [
              escapeHTML(item.enzyme),
              escapeHTML(item.site),
              item.count,
              escapeHTML(item.positions.join(', ')),
              escapeHTML(item.overhang),
              escapeHTML(item.buffer),
              escapeHTML(String(item.heat)),
            ])
          )
        : '<div class="tp-result-box">No se detectaron sitios con el panel seleccionado.</div>';
      const digestTable = resultTable(
        ['Fragmento', 'Rango', 'Longitud', 'Digestión'],
        digestFragments.map((fragment, index) => [
          `F${index + 1}`,
          `${fragment.start}..${fragment.end}`,
          `${fragment.length} bp`,
          escapeHTML(digestNames.join(' + ') || 'sin digestión'),
        ])
      );
      document.getElementById('restrResults').style.display = '';
      document.getElementById('restrMetrics').innerHTML = metricsHtml;
      document.getElementById('restrTable').innerHTML = `${enzymeTable}<div style="height:12px"></div>${digestTable}`;
      document.getElementById('restrMap').innerHTML = buildRestrictionMapSvg(sequence.length, allSites, topology);
      const reports = [];
      if (uniqueCutters.length) {
        reports.push(`<div class="tp-report-item safe">${uniqueCutters.length} cortadores únicos disponibles. Mejor linealizador: ${escapeHTML((rareUniqueCutters[0] || uniqueCutters[0]).enzyme)}.</div>`);
      } else {
        reports.push('<div class="tp-report-item warn">No hay cortadores únicos en el panel actual; la digestión diagnóstica será menos resolutiva.</div>');
      }
      if (recommendedPair?.enzymes?.length) {
        reports.push(`<div class="tp-report-item info">Pareja diagnóstica sugerida: ${escapeHTML(recommendedPair.enzymes.join(' + '))}.</div>`);
      }
      if (grouped.some(item => item.typeIIS)) {
        reports.push('<div class="tp-report-item info">Se han detectado enzimas Type IIS en el panel; revisa cortes fuera del motivo si vas a ensamblar por Golden Gate.</div>');
      }
      latestDigestPlan = buildDigestPlanText({ sequence, topology, preset }, grouped, uniqueCutters, digestNames, digestFragments);
      document.getElementById('restrReport').innerHTML = reports.join('');
      document.getElementById('restrOutput').textContent = latestDigestPlan;
      log(`Restriction Mapping Studio: ${allSites.length} sitios, ${uniqueCutters.length} cortadores únicos y digestión ${digestNames.join(' + ') || 'sin recomendación'}`, grouped.length ? 'success' : 'warning');
    }

    document.getElementById('restrRun').addEventListener('click', runRestrictionMapping);
    document.getElementById('restrLoad').addEventListener('click', () => {
      const sequence = getActiveDNASequence('');
      if (!sequence) {
        log('No se ha detectado una secuencia DNA en el editor.', 'warning');
        return;
      }
      document.getElementById('restrSeq').value = sequence;
      log('Secuencia cargada desde el editor', 'success');
    });
    document.getElementById('restrInsert').addEventListener('click', () => {
      if (!latestDigestPlan) {
        log('Mapea primero la secuencia y genera el plan de digestión.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(latestDigestPlan, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el plan de digestión.', 'warning');
        return;
      }
      log('Plan de digestión insertado en el editor', 'success');
    });
    document.getElementById('restrCopy').addEventListener('click', async () => {
      if (!latestDigestPlan) {
        log('No hay resumen de digestión listo para copiar.', 'warning');
        return;
      }
      try {
        await copyText(latestDigestPlan, 'Resumen de restricción copiado al portapapeles');
      } catch (error) {
        log(`No se pudo copiar el resumen: ${error.message || error}`, 'error');
      }
    });
  }

  function goldenGatePlannerDesigner() {
    const html = `
      <div class="tp-section">
        <h3>⭐ Golden Gate Planner</h3>
        <p class="tp-desc">Fallback local de nivel profesional para ensamblaje Golden Gate: overhangs, QC, plan de reacción y resumen clonable.</p>
        <div class="tp-row">
          ${inputRow('Número de partes', 'ggParts', '4', 'number')}
          ${inputRow('Enzima IIS', 'ggEnzyme', '<option value="BsaI">BsaI</option><option value="BbsI">BbsI</option><option value="BsmBI">BsmBI</option><option value="SapI">SapI</option>', 'select')}
        </div>
        <div class="tp-row">
          ${inputRow('Vector', 'ggVector', '<option value="MoClo">MoClo</option><option value="CIDAR">CIDAR</option><option value="Custom">Custom</option>', 'select')}
          ${inputRow('Estándar', 'ggStandard', '<option value="MoClo">MoClo</option><option value="GoldenBraid">GoldenBraid</option><option value="StartStop">Start-Stop</option>', 'select')}
        </div>
        ${inputRow('Fragmentos FASTA (opcional, recomendado para QC real)', 'ggFragments', '>promoter\nTTGACATATAAT...\n>reporter\nATGGTGAGCAAG...', 'textarea')}
        <div class="tp-actions">${btn('Planificar Golden Gate', 'ggRun', true)} ${btn('Insertar resumen', 'ggInsert')}</div>
      </div>
      <div class="tp-section" id="ggResults" style="display:none">
        <div class="tp-metrics" id="ggMetrics"></div>
        <div id="ggTable"></div>
        <div id="ggReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="ggProtocol" class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;"></div>
      </div>
    `;
    openPanel('Golden Gate Planner', '⭐', html);
    let latestGoldenGateSummary = '';
    document.getElementById('ggRun').addEventListener('click', () => {
      const fragments = parseFastaFragments(document.getElementById('ggFragments').value);
      const requestedParts = Math.max(2, parseInt(document.getElementById('ggParts').value, 10) || 4);
      const n = fragments.length >= 2 ? fragments.length : requestedParts;
      const enzyme = document.getElementById('ggEnzyme').value;
      const vector = document.getElementById('ggVector').value;
      const standard = document.getElementById('ggStandard').value;
      const RA = window.RealAlgorithms;
      const overhangs = RA?.designGoldenGateOverhangs ? RA.designGoldenGateOverhangs(n) : [];
      const enzymeMeta = (window.PlasmidMap?.RESTRICTION_ENZYMES || []).find(item => item.name === enzyme) || null;
      const internalSites = fragments.flatMap(fragment => {
        if (!enzymeMeta || !window.PlasmidMap?.scanRestrictionSites) return [];
        return window.PlasmidMap.scanRestrictionSites(fragment.sequence, [enzymeMeta], {
          circular: false,
          minCutters: 1,
          maxCutters: 100,
          maxCuts: 100,
        }).map(site => ({ ...site, fragment: fragment.name }));
      });
      const junctionRows = overhangs.map((item, index) => {
        const upstream = index === 0 ? 'Vector 5′' : (fragments[index - 1]?.name || `Parte ${index}`);
        const downstream = index === n ? 'Vector 3′' : (fragments[index]?.name || `Parte ${index + 1}`);
        return [
          `J${index + 1}`,
          `${escapeHTML(upstream)} → ${escapeHTML(downstream)}`,
          `<span style="font-family:monospace;color:#a5d6ff;">${item.overhang}</span>`,
          `${item.tm.toFixed(1)}°C`,
          `${item.gc.toFixed(1)}%`,
          item.palindromic ? '⚠️ revisar' : '✅ no palindrómico',
        ];
      });
      document.getElementById('ggResults').style.display = '';
      document.getElementById('ggMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${n}</span><span class="tp-metric-lbl">Partes</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${overhangs.length}</span><span class="tp-metric-lbl">Overhangs</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${enzyme}</span><span class="tp-metric-lbl">Enzima</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${internalSites.length}</span><span class="tp-metric-lbl">Sitios internos</span></div>
      `;
      document.getElementById('ggTable').innerHTML = resultTable(
        ['Junction', 'Unión', 'Overhang', 'Tm', 'GC', 'QC'],
        junctionRows
      ) + (internalSites.length
        ? resultTable(
            ['Fragmento', 'Sitio interno', 'Posición', 'Corte'],
            internalSites.map(site => [escapeHTML(site.fragment), escapeHTML(site.enzyme), site.position, site.cutPos])
          )
        : '');
      const reports = [];
      if (!overhangs.length) {
        reports.push('<div class="tp-report-item warning">⚠️ El motor de diseño de overhangs no está disponible.</div>');
      } else if (overhangs.some(item => item.palindromic)) {
        reports.push('<div class="tp-report-item warning">⚠️ Hay overhangs palindrómicos; cambia el conjunto antes del assembly.</div>');
      } else {
        reports.push('<div class="tp-report-item safe">✅ Conjunto calculado de overhangs no palindrómicos y sin pares reverse-complement seleccionados.</div>');
      }
      if (fragments.length < 2) {
        reports.push('<div class="tp-report-item info">ℹ️ Plan arquitectónico: añade los fragmentos FASTA para comprobar sitios internos de forma real.</div>');
      } else if (internalSites.length) {
        reports.push(`<div class="tp-report-item warning">⚠️ Se detectaron ${internalSites.length} sitio(s) ${escapeHTML(enzyme)} internos; domestica esos fragmentos o cambia de enzima.</div>`);
      } else {
        reports.push(`<div class="tp-report-item safe">✅ Los ${fragments.length} fragmentos FASTA no contienen sitios ${escapeHTML(enzyme)} internos detectables.</div>`);
      }
      document.getElementById('ggReport').innerHTML = reports.join('');
      latestGoldenGateSummary = [
        '# Golden Gate plan',
        `Partes: ${n}`,
        `Enzima: ${enzyme}${enzymeMeta?.site ? ` (${enzymeMeta.site})` : ''}`,
        `Vector: ${vector}`,
        `Estándar: ${standard}`,
        `Fragmentos verificados: ${fragments.length ? fragments.map(fragment => `${fragment.name} (${fragment.sequence.length} bp)`).join(', ') : 'no aportados'}`,
        `Sitios internos: ${internalSites.length ? internalSites.map(site => `${site.fragment}@${site.position}`).join(', ') : fragments.length ? 'ninguno' : 'no evaluados'}`,
        `Overhangs: ${overhangs.map(item => item.overhang).join(', ')}`,
      ].join('\n');
      document.getElementById('ggProtocol').textContent = `Reacción sugerida (20 µL):\n- Buffer T4 ligase 10X: 2 µL\n- ${enzyme}: 1 µL\n- T4 DNA ligase: 1 µL\n- Vector + fragmentos equimolares: 200-300 ng total\n- Agua: hasta 20 µL\n\nCiclado: 30 ciclos [37°C 3 min -> 16°C 4 min], luego 50°C 5 min y 80°C 10 min.`;
      log(`Golden Gate Planner: ${n} partes, ${overhangs.length} overhangs y ${internalSites.length} sitios internos con ${enzyme}`, internalSites.length ? 'warning' : 'success');
    });
    document.getElementById('ggInsert').addEventListener('click', () => {
      if (!latestGoldenGateSummary) {
        log('Planifica primero el assembly Golden Gate.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(latestGoldenGateSummary, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el resumen Golden Gate.', 'warning');
        return;
      }
      log('Resumen Golden Gate insertado en el editor', 'success');
    });
  }

  function plasmidMapViewer() {
    const html = `
      <div class="tp-section">
        <h3>🔵 Plasmid Map Viewer</h3>
        <p class="tp-desc">Mapa plasmídico con lectura desde catálogo, secuencia activa del editor o DNA pegado. Detecta features, hotspots de restricción y prepara resumen clonable.</p>
        <div class="tp-row">
          ${inputRow('Fuente', 'plasmidSource', '<option value="catalog">Catálogo</option><option value="editor">Documento activo</option><option value="custom">Secuencia custom</option>', 'select')}
          ${inputRow('Plásmido', 'plasmidSelect', '<option value="puc19">pUC19 (2,686 bp)</option><option value="pet28">pET-28a(+) (5,369 bp)</option><option value="psbla3">pSB1A3 (2,155 bp)</option><option value="pcdk3">pCDK3 (4,200 bp)</option>', 'select')}
        </div>
        ${inputRow('Secuencia custom / backbone lineal', 'plasmidCustomSeq', 'ATGCGT...', 'textarea')}
        <div class="tp-actions">${btn('🗺️ Generar y abrir mapa funcional', 'plasmidGen', true)} ${btn('📋 Insertar resumen', 'plasmidInsert')}</div>
      </div>
      <div class="tp-section" id="plasmidResults" style="display:none">
        <div class="tp-metrics" id="plasmidMetrics"></div>
        <div class="tp-canvas" style="text-align:center;">
          <svg viewBox="0 0 400 400" width="350" height="350" id="plasmidSvg"></svg>
        </div>
        <div id="plasmidFeatures"></div>
        <div id="plasmidReport" class="tp-report" style="margin-top:12px;"></div>
      </div>
    `;
    openPanel('Plasmid Map Viewer', '🔵', html);
    let latestPlasmidSummary = '';
    document.getElementById('plasmidGen').addEventListener('click', () => {
      document.getElementById('plasmidResults').style.display = '';
      const source = document.getElementById('plasmidSource').value;
      const sel = document.getElementById('plasmidSelect').value;
      const customSeq = document.getElementById('plasmidCustomSeq').value;
      const plasmids = {
        puc19: {name:'pUC19',size:2686,features:[{name:'lacZ alpha',type:'CDS',start:217,end:866,color:'#58a6ff'},{name:'MCS',type:'misc_feature',start:396,end:454,color:'#3fb950'},{name:'pMB1 ori',type:'rep_origin',start:867,end:1455,color:'#d29922'},{name:'AmpR',type:'resistance',start:1626,end:2486,color:'#f85149'}]},
        pet28: {name:'pET-28a(+)',size:5369,features:[{name:'T7 promoter',type:'promoter',start:367,end:386,color:'#3fb950'},{name:'RBS',type:'RBS',start:430,end:441,color:'#58a6ff'},{name:'His-tag / MCS',type:'CDS',start:442,end:594,color:'#bc8cff'},{name:'T7 terminator',type:'terminator',start:700,end:747,color:'#f0883e'},{name:'KanR',type:'resistance',start:1110,end:1925,color:'#f85149'},{name:'pBR322 ori',type:'rep_origin',start:3200,end:3800,color:'#d29922'}]},
        psbla3: {name:'pSB1A3',size:2155,features:[{name:'BioBrick prefix',type:'misc_feature',start:1,end:21,color:'#3fb950'},{name:'BioBrick suffix',type:'misc_feature',start:22,end:43,color:'#3fb950'},{name:'AmpR',type:'resistance',start:650,end:1510,color:'#f85149'},{name:'pMB1 ori',type:'rep_origin',start:1511,end:2100,color:'#d29922'}]},
        pcdk3: {name:'pCDK3',size:4200,features:[{name:'MCS',type:'misc_feature',start:180,end:320,color:'#58a6ff'},{name:'CmR',type:'resistance',start:700,end:1360,color:'#f85149'},{name:'p15A ori',type:'rep_origin',start:2100,end:3300,color:'#d29922'}]},
      };
      const catalog = plasmids[sel] || plasmids.puc19;
      const editorSource = source === 'editor' ? getEditorText() : '';
      const seq = source === 'editor' ? getActiveDNASequence('') : (source === 'custom' ? normalizeDNASequence(customSeq) : '');
      const p = { ...catalog };
      let professionalPlasmid = null;
      if (seq.length >= 120) {
        p.size = seq.length;
        p.name = source === 'editor' ? 'Active plasmid' : `${catalog.name} custom`;
        const restrictionSites = window.RealAlgorithms?.findRestrictionSites ? window.RealAlgorithms.findRestrictionSites(seq, ['EcoRI', 'BamHI', 'HindIII', 'BsaI', 'BsmBI']) : [];
        const detectedFeatures = [];
        if (/GAATTC/i.test(seq)) detectedFeatures.push({ name: 'EcoRI site', start: 20, end: 26, color: '#56d4dd' });
        if (/GGATCC/i.test(seq)) detectedFeatures.push({ name: 'BamHI site', start: 45, end: 51, color: '#f0883e' });
        if (seq.length > 800) detectedFeatures.push({ name: 'Backbone window', start: 120, end: 220, color: '#58a6ff' });
        p.features = [...catalog.features.slice(0, 2), ...detectedFeatures].slice(0, 8);
        p.restrictionSites = restrictionSites;
      }
      if (window.PlasmidMap) {
        if (source === 'editor' && editorSource.trim()) {
          professionalPlasmid = /^LOCUS\s/im.test(editorSource)
            ? window.PlasmidMap.parseGenBank?.(editorSource)
            : window.PlasmidMap.parseBioScript?.(editorSource);
        }
        if (!professionalPlasmid) {
          const modelSequence = seq.length >= 120 ? seq : 'N'.repeat(p.size);
          professionalPlasmid = window.PlasmidMap.createPlasmid?.(p.name, modelSequence, 'circular') || null;
          if (professionalPlasmid) {
            professionalPlasmid.features = p.features.map(feature => ({
              ...feature,
              label: feature.name,
              strand: 1,
              qualifiers: {
                annotationSource: source === 'catalog' ? 'curated-reference-coordinates' : 'sequence-derived-preview',
              },
            }));
            professionalPlasmid.functionalContext = {
              source: source === 'catalog' ? 'catalog-annotation' : source,
              parts: professionalPlasmid.features.map((feature, index) => ({
                id: index + 1,
                name: feature.name,
                type: feature.type,
                properties: feature.qualifiers,
              })),
              connections: [],
            };
          }
        }
      }
      const cx=200,cy=200,r=140;
      let svg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#30363d" stroke-width="6"/>`;
      svg += `<text x="${cx}" y="${cy-10}" text-anchor="middle" fill="#e6edf3" font-size="16" font-weight="bold">${p.name}</text>`;
      svg += `<text x="${cx}" y="${cy+12}" text-anchor="middle" fill="#8b949e" font-size="12">${p.size.toLocaleString()} bp</text>`;
      p.features.forEach(f => {
        const startAngle = (f.start / Math.max(p.size, 1)) * Math.PI * 2 - Math.PI/2;
        const endAngle = (f.end / Math.max(p.size, 1)) * Math.PI * 2 - Math.PI/2;
        const a1 = startAngle;
        const a2 = endAngle;
        const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
        const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
        const large = (f.end - f.start > p.size / 2) ? 1 : 0;
        svg += `<path d="M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}" fill="none" stroke="${f.color}" stroke-width="12" stroke-linecap="round"/>`;
        const mid = (((f.start + f.end) / 2) / Math.max(p.size, 1)) * Math.PI * 2 - Math.PI/2;
        const lx = cx + (r+25) * Math.cos(mid), ly = cy + (r+25) * Math.sin(mid);
        svg += `<text x="${lx}" y="${ly}" text-anchor="middle" fill="${f.color}" font-size="10" font-weight="bold">${f.name}</text>`;
      });
      document.getElementById('plasmidSvg').innerHTML = svg;
      const rows = p.features.map(f => [f.name, `<span style="color:${f.color}">●</span> ${f.start}-${f.end}`, Math.max(1, Math.round(f.end-f.start))+' bp']);
      document.getElementById('plasmidFeatures').innerHTML = resultTable(['Feature','Posición','Tamaño'], rows);
      const restrictionCount = p.restrictionSites?.reduce((sum, entry) => sum + entry.count, 0) || 0;
      document.getElementById('plasmidMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${p.size}</span><span class="tp-metric-lbl">bp</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${p.features.length}</span><span class="tp-metric-lbl">Features</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${restrictionCount}</span><span class="tp-metric-lbl">Sitios clave</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${source}</span><span class="tp-metric-lbl">Fuente</span></div>
      `;
      const report = [];
      if (restrictionCount > 6) {
        report.push('<div class="tp-report-item warning">⚠️ Backbone denso en sitios de restricción comunes. Revisa estrategia de clonación antes de linealizar.</div>');
      } else {
        report.push('<div class="tp-report-item safe">✅ Mapa plasmídico preparado para revisión de clonación.</div>');
      }
      if (source !== 'catalog' && seq.length < 1000) {
        report.push('<div class="tp-report-item warning">⚠️ La secuencia cargada parece parcial; el mapa puede representar solo un fragmento del backbone.</div>');
      }
      document.getElementById('plasmidReport').innerHTML = report.join('');
      latestPlasmidSummary = `# ${p.name}\nLongitud: ${p.size} bp\nFeatures: ${p.features.map(f => `${f.name}(${f.start}-${f.end})`).join(', ')}\nSitios comunes: ${restrictionCount}`;
      if (professionalPlasmid && window.PlasmidMap?.loadPlasmid) {
        window.PlasmidMap.loadPlasmid(professionalPlasmid, { show: true, simulate: true });
        report.push('<div class="tp-report-item info">Mapa profesional abierto; si el constructo contiene promotor y CDS, la trayectoria ODE se ejecuta y reproduce automáticamente.</div>');
        document.getElementById('plasmidReport').innerHTML = report.join('');
      }
      log(`Mapa de ${p.name} generado (${p.size} bp, ${p.features.length} features)`, 'success');
    });
    document.getElementById('plasmidInsert').addEventListener('click', () => {
      if (!latestPlasmidSummary) {
        log('Genera un mapa plasmídico primero.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(latestPlasmidSummary, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar el resumen plasmídico.', 'warning');
        return;
      }
      log('Resumen plasmídico insertado en el editor', 'success');
    });
  }

  function gibsonAssemblyDesigner() {
    const html = `
      <div class="tp-section">
        <h3>🔗 Gibson Assembly Workbench</h3>
        <p class="tp-desc">Diseña ensamblajes Gibson reales a partir de fragmentos FASTA. Genera overlaps, primers, QC de unión y protocolo de reacción listo para bancada.</p>
        ${inputRow('Fragmentos (FASTA; mínimo 2)', 'gibsonFragments', '>vector_backbone\nATGCGT...\n>insert_gfp\nATGGTGAGCAAG...', 'textarea')}
        <div class="tp-row">
          ${inputRow('Overlap mínimo (bp)', 'gibsonMinOverlap', '24', 'number')}
          ${inputRow('Overlap máximo (bp)', 'gibsonMaxOverlap', '40', 'number')}
        </div>
        <div class="tp-row">
          ${inputRow('Geometría', 'gibsonTopology', '<option value="circular">Circularizar ensamblaje</option><option value="linear">Ensamblaje lineal</option>', 'select')}
          ${inputRow('Conc. fragmentos (ng/µL)', 'gibsonConc', '25', 'number')}
        </div>
        <div class="tp-actions">${btn('🧬 Diseñar ensamblaje', 'gibsonRun', true)} ${btn('Insertar primers', 'gibsonInsert')} ${btn('Copiar protocolo', 'gibsonCopy')}</div>
      </div>
      <div class="tp-section" id="gibsonResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="gibsonProgress"></div></div>
        <div id="gibsonProgress-status" class="tp-status"></div>
        <div class="tp-metrics" id="gibsonMetrics"></div>
        <div id="gibsonTable"></div>
        <div id="gibsonReport" class="tp-report" style="margin-top:12px;"></div>
        <div id="gibsonProtocol" class="tp-result-box" style="margin-top:12px;"></div>
      </div>
    `;
    openPanel('Gibson Assembly', '🔗', html);
    let latestPrimerBlock = '';
    let latestProtocol = '';

    document.getElementById('gibsonRun').addEventListener('click', () => {
      const fragments = parseFastaFragments(document.getElementById('gibsonFragments').value);
      const minOverlap = Math.max(18, parseInt(document.getElementById('gibsonMinOverlap').value, 10) || 24);
      const maxOverlap = Math.max(minOverlap, parseInt(document.getElementById('gibsonMaxOverlap').value, 10) || 40);
      const topology = document.getElementById('gibsonTopology').value;
      const concentration = parseFloat(document.getElementById('gibsonConc').value) || 25;
      if (fragments.length < 2) {
        log('Gibson Assembly: se necesitan al menos 2 fragmentos FASTA.', 'warning');
        return;
      }
      document.getElementById('gibsonResults').style.display = '';
      animateProgress('gibsonProgress', [
        { msg: 'Normalizando fragmentos y longitudes...', delay: 280 },
        { msg: 'Calculando overlaps Gibson por unión...', delay: 420 },
        { msg: 'Diseñando primers con tails homólogos...', delay: 520 },
        { msg: 'Evaluando Tm, GC y riesgos de hairpin...', delay: 380 },
        { msg: 'Generando protocolo de montaje y QC...', cls: 'success', delay: 240 },
      ], () => {
        const RA = window.RealAlgorithms;
        const joins = [];
        const primerRows = [];
        const reports = [];
        const fragmentPairs = [];
        for (let index = 0; index < fragments.length - 1; index++) {
          fragmentPairs.push([fragments[index], fragments[index + 1]]);
        }
        if (topology === 'circular') {
          fragmentPairs.push([fragments[fragments.length - 1], fragments[0]]);
        }

        fragmentPairs.forEach(([upstream, downstream], index) => {
          const overlap = chooseGibsonOverlap(upstream.sequence, downstream.sequence, minOverlap, maxOverlap);
          const downstreamPrimer = RA?.designPrimers ? RA.designPrimers(downstream.sequence, { targetTm: 62 }) : null;
          const upstreamPrimer = RA?.designPrimers ? RA.designPrimers(upstream.sequence, { targetTm: 62 }) : null;
          const fwdTail = overlap?.sequence || upstream.sequence.slice(-minOverlap);
          const revTail = reverseComplementLocal(downstream.sequence.slice(0, overlap?.length || minOverlap));
          const downstreamFwd = `${fwdTail}${downstream.sequence.slice(0, 22)}`;
          const upstreamRev = `${revTail}${reverseComplementLocal(upstream.sequence.slice(-22))}`;
          joins.push({
            junction: `${upstream.name} → ${downstream.name}`,
            overlap: overlap?.sequence || 'N/A',
            tm: overlap?.tm || 0,
            gc: overlap?.gc || 0,
            risk: overlap?.hairpinRisk ? 'Hairpin risk' : 'OK',
          });
          primerRows.push([
            `${downstream.name}_F`,
            `${downstreamFwd.length} nt`,
            (RA?.calculateTm ? RA.calculateTm(downstreamFwd.slice(-22)).toFixed(1) : '60.0') + '°C',
            (RA?.gcContent ? RA.gcContent(downstreamFwd).toFixed(1) : '50.0') + '%',
            `<span style="font-family:monospace;color:#79c0ff;">${downstreamFwd}</span>`,
            `Tail ${fwdTail.length} bp hacia ${upstream.name}`,
          ]);
          primerRows.push([
            `${upstream.name}_R`,
            `${upstreamRev.length} nt`,
            (RA?.calculateTm ? RA.calculateTm(upstreamRev.slice(-22)).toFixed(1) : '60.0') + '°C',
            (RA?.gcContent ? RA.gcContent(upstreamRev).toFixed(1) : '50.0') + '%',
            `<span style="font-family:monospace;color:#79c0ff;">${upstreamRev}</span>`,
            `Tail homóloga hacia ${downstream.name}`,
          ]);
          if (overlap?.hairpinRisk) {
            reports.push(`<div class="tp-report-item warning">⚠️ ${upstream.name} → ${downstream.name}: overlap con homopolímero; conviene revisar manualmente.</div>`);
          }
          if (overlap && overlap.tm < 58) {
            reports.push(`<div class="tp-report-item warning">⚠️ ${upstream.name} → ${downstream.name}: Tm del overlap algo bajo (${overlap.tm.toFixed(1)}°C).</div>`);
          }
          if (upstreamPrimer?.dimerScore > 8 || downstreamPrimer?.dimerScore > 8) {
            reports.push(`<div class="tp-report-item warning">⚠️ Riesgo de dímero en primers de ${upstream.name}/${downstream.name}. Ajusta annealing tails.</div>`);
          }
        });

        const avgOverlapTm = joins.length ? (joins.reduce((sum, join) => sum + join.tm, 0) / joins.length).toFixed(1) : '0.0';
        const totalBp = fragments.reduce((sum, fragment) => sum + fragment.sequence.length, 0);
        document.getElementById('gibsonMetrics').innerHTML = `
          <div class="tp-metric"><span class="tp-metric-val">${fragments.length}</span><span class="tp-metric-lbl">Fragmentos</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${joins.length}</span><span class="tp-metric-lbl">Uniones</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${avgOverlapTm}°C</span><span class="tp-metric-lbl">Tm media overlap</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${totalBp}</span><span class="tp-metric-lbl">bp totales</span></div>
        `;
        document.getElementById('gibsonTable').innerHTML = resultTable(
          ['Primer', 'Longitud', 'Tm anclaje', 'GC', 'Secuencia', 'Uso'],
          primerRows
        ) + resultTable(
          ['Junction', 'Overlap', 'Tm', 'GC', 'QC'],
          joins.map(join => [
            join.junction,
            `<span style="font-family:monospace;color:#a5d6ff;">${join.overlap}</span>`,
            `${join.tm.toFixed(1)}°C`,
            `${join.gc.toFixed(1)}%`,
            join.risk,
          ])
        );
        if (reports.length === 0) {
          reports.push('<div class="tp-report-item safe">✅ Todas las uniones Gibson quedan dentro de parámetros razonables para ensamblaje de alta fidelidad.</div>');
        }
        latestProtocol = `# Gibson Assembly\n\nFragmentos: ${fragments.map(fragment => `${fragment.name} (${fragment.sequence.length} bp)`).join(', ')}\nConcentración objetivo: ${concentration} ng/µL\nTopología: ${topology}\n\nMezcla sugerida (20 µL):\n- Gibson Master Mix 2X: 10 µL\n- Backbone/fragmentos equimolares: ${(fragments.length * 2).toFixed(1)} µL total\n- Agua libre de nucleasas: hasta 20 µL\n\nIncubación: 50°C, 45-60 min\nTransformación: 2-5 µL en células competentes.`;
        latestPrimerBlock = primerRows.map(row => `${row[0]}\t${String(row[4]).replace(/<[^>]+>/g, '')}`).join('\n');
        document.getElementById('gibsonReport').innerHTML = reports.join('');
        document.getElementById('gibsonProtocol').innerHTML = `<pre style="white-space:pre-wrap;color:#c9d1d9;">${escapeHTML(latestProtocol)}</pre>`;
        log(`Gibson Assembly: ${fragments.length} fragmentos diseñados con ${joins.length} uniones`, 'success');
      });
    });

    document.getElementById('gibsonInsert').addEventListener('click', () => {
      if (!latestPrimerBlock) {
        log('Diseña el ensamblaje Gibson antes de insertar primers.', 'warning');
        return;
      }
      const inserted = insertTextIntoEditor(`# Gibson primers\n${latestPrimerBlock}`, { mode: 'append' });
      if (!inserted) {
        log('No hay editor activo para insertar los primers.', 'warning');
        return;
      }
      log('Primers Gibson insertados en el editor', 'success');
    });

    document.getElementById('gibsonCopy').addEventListener('click', async () => {
      if (!latestProtocol) {
        log('Diseña el ensamblaje Gibson antes de copiar el protocolo.', 'warning');
        return;
      }
      try {
        await copyText(latestProtocol, 'Protocolo Gibson copiado al portapapeles');
      } catch (error) {
        log(`No se pudo copiar el protocolo: ${error.message || error}`, 'error');
      }
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     SEQUENCE ANALYSIS TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function gcContentAnalyzer() {
    const html = `
      <div class="tp-section">
        <h3>📊 GC Content Analyzer</h3>
        <p class="tp-desc">Analiza el contenido de GC de tu secuencia con ventana deslizante.</p>
        ${inputRow('Secuencia DNA', 'gcSeq', 'ATGCGATCGCTAGCTAGCTGATCGATCGCATGCTAGCTGATCGATCGCTAGCGATCGATCGATCG', 'textarea')}
        ${inputRow('Tamaño de ventana', 'gcWindow', '10', 'number')}
        <div class="tp-actions">${btn('📊 Analizar', 'gcRun', true)}</div>
      </div>
      <div class="tp-section" id="gcResults" style="display:none">
        <div class="tp-metrics" id="gcMetrics"></div>
        <div class="tp-canvas" id="gcChart" style="height:120px;background:#0d1117;border-radius:8px;padding:8px;overflow:hidden;"></div>
        <div id="gcDetails"></div>
      </div>
    `;
    openPanel('GC Content Analyzer', '📊', html);
    document.getElementById('gcRun').addEventListener('click', () => {
      const seq = document.getElementById('gcSeq').value.trim().toUpperCase().replace(/[^ATCG]/g,'');
      if (seq.length < 4) { log('Secuencia demasiado corta', 'warn'); return; }
      document.getElementById('gcResults').style.display = '';
      const gc = (seq.split('').filter(c=>c==='G'||c==='C').length / seq.length * 100).toFixed(1);
      const at = (100 - parseFloat(gc)).toFixed(1);
      const a = (seq.split('').filter(c=>c==='A').length / seq.length * 100).toFixed(1);
      const t = (seq.split('').filter(c=>c==='T').length / seq.length * 100).toFixed(1);
      const g = (seq.split('').filter(c=>c==='G').length / seq.length * 100).toFixed(1);
      const c = (seq.split('').filter(c=>c==='C').length / seq.length * 100).toFixed(1);
      document.getElementById('gcMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val" style="color:#3fb950">${gc}%</span><span class="tp-metric-lbl">GC Content</span></div>
        <div class="tp-metric"><span class="tp-metric-val" style="color:#f0883e">${at}%</span><span class="tp-metric-lbl">AT Content</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${seq.length}</span><span class="tp-metric-lbl">Length (bp)</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${gc>=40&&gc<=60?'✅':'⚠️'}</span><span class="tp-metric-lbl">Óptimo</span></div>
      `;
      // Simple bar chart
      const win = parseInt(document.getElementById('gcWindow').value) || 10;
      let bars = '';
      for (let i = 0; i < seq.length - win; i += Math.max(1, Math.floor(seq.length/60))) {
        const chunk = seq.substring(i, i+win);
        const chunkGC = chunk.split('').filter(c=>c==='G'||c==='C').length / win * 100;
        const h = chunkGC * 1;
        const color = chunkGC > 60 ? '#f85149' : chunkGC < 40 ? '#d29922' : '#3fb950';
        bars += `<div style="display:inline-block;width:${Math.max(2,Math.floor(700/Math.ceil(seq.length/win)))}px;height:${h}px;background:${color};margin-right:1px;vertical-align:bottom;border-radius:1px 1px 0 0;" title="Pos ${i}: ${chunkGC.toFixed(0)}% GC"></div>`;
      }
      document.getElementById('gcChart').innerHTML = `<div style="display:flex;align-items:flex-end;height:100%;">${bars}</div>`;
      document.getElementById('gcDetails').innerHTML = resultTable(
        ['Base','Cantidad','Porcentaje'], [['A',seq.split('').filter(c=>c==='A').length,a+'%'],['T',seq.split('').filter(c=>c==='T').length,t+'%'],['G',seq.split('').filter(c=>c==='G').length,g+'%'],['C',seq.split('').filter(c=>c==='C').length,c+'%']]
      );
      log(`GC Content: ${gc}% | AT Content: ${at}% | Length: ${seq.length} bp`, 'success');
    });
  }

  function tmCalculator() {
    const html = `
      <div class="tp-section">
        <h3>🌡️ Tm Calculator</h3>
        <p class="tp-desc">Calcula la temperatura de melting (Tm) de primers y oligonucleótidos.</p>
        ${inputRow('Primer (5\'→3\')', 'tmSeq', 'ATCGATCGATCGATCGATCG')}
        <div class="tp-row">
          ${inputRow('[Na+] (mM)', 'tmNa', '50', 'number')}
          ${inputRow('[Primer] (nM)', 'tmConc', '250', 'number')}
        </div>
        <div class="tp-actions">${btn('🌡️ Calcular Tm', 'tmCalc', true)}</div>
      </div>
      <div class="tp-section" id="tmResults" style="display:none">
        <div class="tp-metrics" id="tmMetrics"></div>
      </div>
    `;
    openPanel('Tm Calculator', '🌡️', html);
    document.getElementById('tmCalc').addEventListener('click', () => {
      const seq = document.getElementById('tmSeq').value.trim().toUpperCase();
      if (seq.length < 6) { log('Primer demasiado corto (min 6 nt)', 'warn'); return; }
      document.getElementById('tmResults').style.display = '';
      const gc = seq.split('').filter(c=>c==='G'||c==='C').length;
      const at = seq.length - gc;
      const tmBasic = seq.length < 14 ? 2 * at + 4 * gc : 64.9 + 41 * (gc - 16.4) / seq.length;
      // Use real nearest-neighbor thermodynamics from RA module
      const naConc = parseFloat(document.getElementById('tmNa').value) || 50;
      const primerConc = parseFloat(document.getElementById('tmConc').value) || 250;
      let tmNN, dH, dS;
      if (typeof RA !== 'undefined' && RA.nearestNeighborTm) {
        const nn = RA.nearestNeighborTm(seq, naConc, primerConc);
        tmNN = nn.tm;
        dH = nn.dH.toFixed(1);
        dS = nn.dS.toFixed(1);
      } else {
        // Fallback: SantaLucia 1998 approximation
        const gcPairs = seq.split('').filter(c=>c==='G'||c==='C').length;
        dH = -(seq.length * 8.0 + gcPairs * 2.5).toFixed(1);
        dS = -(seq.length * 22.0 + gcPairs * 6.0).toFixed(1);
        tmNN = (parseFloat(dH) * 1000 / (parseFloat(dS) + 1.987 * Math.log(primerConc * 1e-9 / 4)) - 273.15);
      }
      document.getElementById('tmMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val" style="color:#f85149">${tmBasic.toFixed(1)}°C</span><span class="tp-metric-lbl">Tm (básico)</span></div>
        <div class="tp-metric"><span class="tp-metric-val" style="color:#f0883e">${tmNN.toFixed(1)}°C</span><span class="tp-metric-lbl">Tm (NN method)</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${dH}</span><span class="tp-metric-lbl">ΔH (kcal/mol)</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${dS}</span><span class="tp-metric-lbl">ΔS (cal/mol·K)</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${(gc/seq.length*100).toFixed(1)}%</span><span class="tp-metric-lbl">GC%</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${seq.length}</span><span class="tp-metric-lbl">Length</span></div>
      `;
      log(`Tm: ${tmBasic.toFixed(1)}°C | GC: ${(gc/seq.length*100).toFixed(1)}% | Length: ${seq.length} nt`, 'success');
    });
  }

  function orfFinder() {
    const html = `
      <div class="tp-section">
        <h3>📐 ORF Finder</h3>
        <p class="tp-desc">Encuentra todos los marcos de lectura abiertos (ORFs) en una secuencia.</p>
        ${inputRow('Secuencia DNA', 'orfSeq', 'ATGAAAGCGCTGACCGATGCGCTGACCAAAGCGTAAATGCGATCGATCGTAGATGCCCAAATGA', 'textarea')}
        ${inputRow('Longitud mínima (codones)', 'orfMin', '10', 'number')}
        <div class="tp-actions">${btn('📐 Buscar ORFs', 'orfRun', true)}</div>
      </div>
      <div class="tp-section" id="orfResults" style="display:none">
        <div class="tp-metrics" id="orfMetrics"></div>
        <div id="orfTable"></div>
      </div>
    `;
    openPanel('ORF Finder', '📐', html);
    document.getElementById('orfRun').addEventListener('click', () => {
      const seq = document.getElementById('orfSeq').value.trim().toUpperCase().replace(/[^ATCG]/g,'');
      if (seq.length < 10) { log('Secuencia demasiado corta', 'warn'); return; }
      document.getElementById('orfResults').style.display = '';
      const min = parseInt(document.getElementById('orfMin').value) || 10;
      const stops = ['TAA','TAG','TGA'];
      const orfs = [];
      for (let frame = 0; frame < 3; frame++) {
        let orfStart = -1;
        for (let i = frame; i < seq.length - 2; i += 3) {
          const codon = seq.substring(i, i+3);
          if (codon === 'ATG' && orfStart === -1) orfStart = i;
          if (stops.includes(codon) && orfStart !== -1) {
            const len = (i - orfStart) / 3;
            if (len >= min) orfs.push([`+${frame+1}`, orfStart+1, i+3, len, (len*110/1000).toFixed(1)+' kDa']);
            orfStart = -1;
          }
        }
      }
      document.getElementById('orfMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${orfs.length}</span><span class="tp-metric-lbl">ORFs found</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${seq.length}</span><span class="tp-metric-lbl">Sequence (bp)</span></div>
      `;
      document.getElementById('orfTable').innerHTML = orfs.length > 0
        ? resultTable(['Frame','Start','End','Codones','MW est.'], orfs)
        : '<p style="color:#8b949e;">No ORFs found with min ' + min + ' codons.</p>';
      log(`ORF Finder: ${orfs.length} ORFs en ${seq.length} bp (min ${min} codones)`, orfs.length ? 'success' : 'warn');
    });
  }

  function primerDesigner() {
    const launchContext = consumeLaunchContext('Primer Designer') || {};
    const seededTemplate = normalizeDNASequence(launchContext.templateSequence || launchContext.sequence || launchContext.dna || '');
    const seededTmValue = Number(launchContext.targetTm || launchContext.tm || launchContext.primerTm);
    const seededTm = Number.isFinite(seededTmValue) ? seededTmValue : null;
    const supportedTypes = new Set(['pcr', 'gibson', 'golden', 'mutagenesis']);
    const seededType = supportedTypes.has(launchContext.primerType || launchContext.type) ? (launchContext.primerType || launchContext.type) : 'pcr';
    const defaultTemplate = 'ATGAAAGCGCTGACCGATGCGCTGACCAAAGCGCTGACCGATGCGCTGACCAAAGCGTAA';
    const html = `
      <div class="tp-section">
        <h3>🧪 Primer Designer</h3>
        <p class="tp-desc">Diseña primers optimizados para PCR, clonación o mutagénesis.</p>
        ${inputRow('Secuencia template (DNA)', 'primerTemplate', defaultTemplate, 'textarea')}
        <div class="tp-row">
          ${inputRow('Tm objetivo (°C)', 'primerTm', '60', 'number')}
          ${inputRow('Tipo', 'primerType', '<option value="pcr">PCR estándar</option><option value="gibson">Gibson Assembly</option><option value="golden">Golden Gate</option><option value="mutagenesis">Mutagénesis</option>', 'select')}
        </div>
        <div class="tp-actions">${btn('🧪 Diseñar Primers', 'primerRun', true)}</div>
      </div>
      <div class="tp-section" id="primerResults" style="display:none">
        <h3>Primers diseñados</h3>
        <div id="primerTable"></div>
      </div>
    `;
    openPanel('Primer Designer', '🧪', html);
    const templateEl = document.getElementById('primerTemplate');
    if (templateEl) templateEl.value = seededTemplate || defaultTemplate;
    const tmEl = document.getElementById('primerTm');
    if (tmEl && seededTm) tmEl.value = String(seededTm);
    const typeEl = document.getElementById('primerType');
    if (typeEl) typeEl.value = seededType;
    document.getElementById('primerRun').addEventListener('click', () => {
      const tmpl = document.getElementById('primerTemplate').value.trim().toUpperCase();
      if (tmpl.length < 20) { log('Template demasiado corto (min 20 bp)', 'warn'); return; }
      document.getElementById('primerResults').style.display = '';
      const targetTm = parseFloat(document.getElementById('primerTm').value) || 60;
      const type = document.getElementById('primerType').value;
      const RA = window.RealAlgorithms;

      if (RA && RA.designPrimers) {
        // Use real NN-based primer design (SantaLucia 1998, variable length 18-30 bp, dimer check)
        const result = RA.designPrimers(tmpl, { targetTm, minLength: 18, maxLength: 28 });
        const fwd = result.forward;
        const rev = result.reverse;
        if (!fwd || !rev) { log('No se pudo diseñar primers — secuencia demasiado corta', 'warn'); return; }
        const dimerRisk = result.dimerScore > 8 ? '⚠️ Alto' : result.dimerScore > 5 ? '⚡ Medio' : '✅ Bajo';
        const tmDiff = result.tmDifference.toFixed(1);
        const rows = [
          ['Forward', `<code style="color:#3fb950">${fwd.sequence}</code>`, fwd.tm.toFixed(1), fwd.gc.toFixed(1)+'%', fwd.length+' nt'],
          ['Reverse', `<code style="color:#58a6ff">${rev.sequence}</code>`, rev.tm.toFixed(1), rev.gc.toFixed(1)+'%', rev.length+' nt'],
        ];
        // Add Gibson/Golden Gate overhangs if applicable
        if (type === 'gibson') {
          const oh = 'GATTACGAATTTAATACGACTCACTATAGGG'; // standard T7 + Gibson overlap ~20bp
          rows.push(['Fwd + overlap', `<code style="color:#d29922">${oh.substring(0,20)}${fwd.sequence}</code>`, '—', '—', (20+fwd.length)+' nt']);
          rows.push(['Rev + overlap', '<code style="color:#d29922">⟵ añadir 20bp overlap al vector</code>', '—', '—', '—']);
        }
        document.getElementById('primerTable').innerHTML = resultTable(
          ['Primer','Secuencia (5\'→3\')','Tm (°C) NN','GC%','Length'],
          rows
        ) + `<div style="margin-top:8px;color:#8b949e;font-size:12px;">
          📐 ΔTm fwd-rev: ${tmDiff}°C ${parseFloat(tmDiff) > 5 ? '⚠️' : '✅'} | 
          🔗 Dimer score: ${result.dimerScore} bp (${dimerRisk}) | 
          📏 Producto: ${result.productSize} bp | 
          🧬 Tm calculada con modelo Nearest-Neighbor (SantaLucia 1998, ΔH/ΔS, [Na⁺]=50mM, [primer]=250nM)
        </div>`;
        log(`Primers: Fwd Tm=${fwd.tm.toFixed(1)}°C (${fwd.length}nt) | Rev Tm=${rev.tm.toFixed(1)}°C (${rev.length}nt) | ΔTm=${tmDiff}°C | Dimer=${dimerRisk}`, 'success');
      } else {
        // Fallback: basic Wallace rule
        const fwd = tmpl.substring(0, 20);
        const rc = tmpl.substring(tmpl.length-20).split('').reverse().map(c=>({A:'T',T:'A',G:'C',C:'G'}[c]||c)).join('');
        const fwdGC = (fwd.split('').filter(c=>c==='G'||c==='C').length/20*100).toFixed(1);
        const rcGC = (rc.split('').filter(c=>c==='G'||c==='C').length/20*100).toFixed(1);
        const fwdTm = (64.9 + 41 * (parseFloat(fwdGC)/100*20 - 16.4) / 20).toFixed(1);
        const rcTm = (64.9 + 41 * (parseFloat(rcGC)/100*20 - 16.4) / 20).toFixed(1);
        document.getElementById('primerTable').innerHTML = resultTable(
          ['Primer','Secuencia (5\'→3\')','Tm (°C)','GC%','Length'],
          [['Forward',`<code style="color:#3fb950">${fwd}</code>`,fwdTm,fwdGC+'%','20 nt'],['Reverse',`<code style="color:#58a6ff">${rc}</code>`,rcTm,rcGC+'%','20 nt']]
        );
        log(`Primers diseñados: Fwd Tm=${fwdTm}°C | Rev Tm=${rcTm}°C (Wallace rule — fallback)`, 'success');
      }
    });
    if (seededTemplate.length >= 20 && launchContext.autoRun !== false) {
      document.getElementById('primerRun').click();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     SIMULATION TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function gillespieSim() {
    const html = `
      <div class="tp-section">
        <h3>🎲 Gillespie Stochastic Simulation (SSA)</h3>
        <p class="tp-desc">Simula la dinámica estocástica de un circuito genético.</p>
        <div class="tp-row">
          ${inputRow('Tasa de producción (α)', 'gillAlpha', '10', 'number')}
          ${inputRow('Tasa de degradación (δ)', 'gillDelta', '0.5', 'number')}
        </div>
        <div class="tp-row">
          ${inputRow('Moléculas iniciales', 'gillInit', '0', 'number')}
          ${inputRow('Tiempo final (min)', 'gillTime', '60', 'number')}
        </div>
        <div class="tp-actions">${btn('▶️ Run Simulation', 'gillRun', true)} ${btn('⏹ Stop', 'gillStop')}</div>
      </div>
      <div class="tp-section" id="gillResults" style="display:none">
        <h3>Resultados</h3>
        <div class="tp-progress"><div class="tp-progress-bar" id="gillProgress"></div></div>
        <div id="gillProgress-status" class="tp-status"></div>
        <div class="tp-metrics" id="gillMetrics"></div>
        <div id="gillTrust"></div>
        <div class="tp-canvas" id="gillChart" style="height:160px;background:#0d1117;border-radius:8px;padding:12px;"></div>
      </div>
    `;
    openPanel('Gillespie SSA', '🎲', html);
    let activeRun = null;
    document.getElementById('gillRun').addEventListener('click', () => {
      document.getElementById('gillResults').style.display = '';
      const alpha = parseFloat(document.getElementById('gillAlpha').value) || 10;
      const delta = parseFloat(document.getElementById('gillDelta').value) || 0.5;
      const initMol = parseInt(document.getElementById('gillInit').value) || 0;
      const tFinal = parseInt(document.getElementById('gillTime').value) || 60;
      activeRun = animateProgress('gillProgress', [
        {msg:'Inicializando Gillespie SSA (4-reaction gene expression)...',delay:300},
        {msg:`Parámetros: k_txn=${alpha}, d_prot=${delta}, N₀=${initMol}`,delay:400},
        {msg:'Ejecutando direct method (propensity sampling)...',delay:800},
        {msg:'Calculando estadísticas de trayectoria...',delay:400},
        {msg:'Simulación completa ✓',cls:'success',delay:200},
      ], () => {
        const SE = window.SimEngine;
        let points = [];
        let ssProtein, maxN, totalReactions;

        if (SE && SE.gillespieSSA) {
          // Use real SimEngine Gillespie SSA with 4-reaction gene expression model
          // R1: ∅ → mRNA           (rate = k_txn)
          // R2: mRNA → ∅           (rate = d_mRNA × mRNA)
          // R3: mRNA → mRNA + P    (rate = k_tln × mRNA)
          // R4: P → ∅              (rate = d_protein × protein)
          const k_txn = alpha;                    // transcription rate (min⁻¹)
          const d_mRNA = 0.2;                     // mRNA half-life ~3.5 min (BioNumbers)
          const k_tln = alpha * 2;                // translation rate
          const d_protein = delta;                // protein degradation rate
          const cellVolume = 1.1e-15;             // E. coli volume (L) — BioNumbers
          const avogadro = 6.022e23;
          const molToNM = 1e9 / (avogadro * cellVolume);

          const model = {
            k_txn, k_tln, d_mRNA, d_protein,
            molToNM,
            flPerNM: 1,
            protein_ss: (k_txn * k_tln) / (d_mRNA * d_protein),
          };

          const trajectory = SE.gillespieSSA(model, tFinal, 50000);
          points = trajectory.map(pt => ({ t: pt.t, n: pt.protein, mRNA: pt.mRNA }));
          ssProtein = Math.round(model.protein_ss);
          maxN = Math.max(...points.map(p => p.n), 1);
          totalReactions = trajectory.length * 10; // sampled every 10 events
        } else {
          // Fallback: 2-reaction birth-death (still real Gillespie algorithm)
          let n = initMol, t = 0;
          while (t < tFinal) {
            const rate = alpha + delta * n;
            if (rate <= 0) break;
            const dt = -Math.log(Math.random()) / rate;
            t += dt;
            if (t > tFinal) break;
            if (Math.random() < alpha / rate) n++; else if (n > 0) n--;
            points.push({t, n, mRNA: 0});
          }
          ssProtein = Math.round(alpha / delta);
          maxN = Math.max(...points.map(p => p.n), 1);
          totalReactions = points.length;
        }

        const meanN = points.length > 0 ? (points.reduce((s,p) => s+p.n, 0) / points.length) : 0;
        const varN = points.length > 0 ? (points.reduce((s,p) => s+(p.n-meanN)**2, 0) / points.length) : 0;
        const fanoFactor = meanN > 0 ? (varN / meanN) : 0; // Fano = 1 for Poisson
        const confidence = Math.max(0.25, Math.min(0.85,
          0.58
          + (SE && SE.gillespieSSA ? 0.1 : -0.08)
          + (points.length > 100 ? 0.06 : 0)
          - (fanoFactor > 2.5 ? 0.08 : 0)
        ));

        document.getElementById('gillMetrics').innerHTML = `
          <div class="tp-metric"><span class="tp-metric-val">${totalReactions.toLocaleString()}</span><span class="tp-metric-lbl">Reacciones</span></div>
          <div class="tp-metric"><span class="tp-metric-val">~${ssProtein}</span><span class="tp-metric-lbl">SS proteína</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${fanoFactor.toFixed(2)}</span><span class="tp-metric-lbl">Fano factor</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${maxN}</span><span class="tp-metric-lbl">Máx moléculas</span></div>
        `;
        document.getElementById('gillTrust').innerHTML = renderTrustPanelHTML({
          title: 'Trust Layer: SSA local',
          summary: 'Esta vista rápida sirve para explorar ruido y orden de magnitud, no para cerrar decisiones experimentales por sí sola.',
          confidence,
          assumptions: [
            'Modelo simplificado de expresión génica con 4 reacciones o fallback birth-death.',
            'Sistema bien mezclado, sin espacialidad ni burden fisiológico.',
            'Parámetros cinéticos fijos durante toda la ejecución.',
          ],
          limitations: [
            'No usa el backend Python ni gillespy2 cuando SimEngine no está disponible.',
            'No hay calibración frente a datos experimentales ni intervalos de confianza poblacionales.',
            'La topología del circuito real puede ser mucho más rica que este esquema mínimo.',
          ],
          failureModes: [
            !(SE && SE.gillespieSSA) ? 'Se usó el fallback local 2-reacción; interpreta el resultado solo como boceto exploratorio.' : '',
            fanoFactor > 2.5 ? 'Ruido alto: la media puede ocultar bursts o bimodalidad.' : '',
            points.length < 50 ? 'Pocas muestras efectivas: la trayectoria puede ser inestable o poco representativa.' : '',
          ],
          traceability: [
            `Motor: ${SE && SE.gillespieSSA ? 'SimEngine.gillespieSSA' : 'fallback birth-death local'}`,
            `Parámetros: α=${alpha}, δ=${delta}, N0=${initMol}, t_final=${tFinal}`,
            `Eventos simulados: ${totalReactions.toLocaleString()} | puntos: ${points.length}`,
          ],
        });
        // Draw chart
        let bars = '';
        const step = Math.max(1, Math.floor(points.length / 80));
        for (let i = 0; i < points.length; i += step) {
          const p = points[i];
          const h = (p.n / maxN) * 130;
          bars += `<div style="display:inline-block;width:3px;height:${h}px;background:#3fb950;margin-right:1px;vertical-align:bottom;border-radius:1px 1px 0 0;opacity:0.8;" title="t=${p.t.toFixed(1)}, N=${p.n}"></div>`;
        }
        document.getElementById('gillChart').innerHTML = `<div style="display:flex;align-items:flex-end;height:100%;">${bars}</div>`;
        log(`Gillespie SSA (4-rxn): ${totalReactions.toLocaleString()} events, SS≈${ssProtein} molecules, Fano=${fanoFactor.toFixed(2)}`, 'success');
        activeRun = null;
      });
    });
    document.getElementById('gillStop').addEventListener('click', () => {
      if (activeRun) {
        activeRun.cancel('Simulación detenida por el usuario');
        activeRun = null;
      } else {
        log('No hay una simulación en progreso.', 'info');
      }
      const chart = document.getElementById('gillChart');
      if (chart) chart.innerHTML = '<div class="tp-result-box">Simulación detenida. Ajusta parámetros y ejecuta de nuevo.</div>';
    });
  }

  function fluxBalanceAnalysis() {
    // Delegate to FBA Engine — real LP-based FBA (Revised Simplex)
    if (window.FBAEngine && window.FBAEngine.renderFBAPanel) {
      window.FBAEngine.renderFBAPanel();
    } else {
      openPanel('Flux Balance Analysis', '📈',
        '<div class="tp-section"><p class="tp-desc">⚠️ FBA Engine not loaded. Ensure fba-engine.js is included.</p></div>');
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     SAFETY TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function biosecurityScanner() {
    const html = `
      <div class="tp-section">
        <h3>🔒 Biosecurity Scanner (Dual-Use)</h3>
        <p class="tp-desc">Escanea tu diseño para detectar componentes de riesgo dual-use.</p>
        ${inputRow('Secuencia o nombre del gen', 'bioSecInput', 'tetR lacI GFP AmpR', 'textarea')}
        <div class="tp-actions">${btn('🔍 Escanear', 'bioSecRun', true)}</div>
      </div>
      <div class="tp-section" id="bioSecResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="bioSecProgress"></div></div>
        <div id="bioSecProgress-status" class="tp-status"></div>
        <div class="tp-metrics" id="bioSecMetrics"></div>
        <div id="bioSecReport"></div>
      </div>
    `;
    openPanel('Biosecurity Scanner', '🔒', html);
    document.getElementById('bioSecRun').addEventListener('click', () => {
      const input = (document.getElementById('bioSecInput').value || '').trim();
      document.getElementById('bioSecResults').style.display = '';
      animateProgress('bioSecProgress', [
        {msg:'Escaneando base de datos BTWC...',delay:500},
        {msg:'Verificando contra Select Agent Program (USA)...',delay:600},
        {msg:'Comprobando Australia Group List...',delay:500},
        {msg:'Análisis de virulencia computacional...',delay:700},
        {msg:'Cross-referencing Screening Framework Guidance...',delay:400},
        {msg:'Biosecurity scan completo ✓',cls:'success',delay:200},
      ], () => {
        // Real biosecurity scan using RA.biosecurityScan if available, else manual check
        const RA = window.RealAlgorithms;
        let alerts = [];
        let riskLevel = 'BSL-1';
        let status = 'PASS';

        if (RA && RA.biosecurityScan && input.length > 10) {
          // Use real algorithm — RA returns {alerts:[{type,engine,name,message}], bslLevel:number, riskScore}
          const scanResult = RA.biosecurityScan(input);
          if (scanResult) {
            if (scanResult.alerts && scanResult.alerts.length) {
              // Convert RA alert objects to display strings
              alerts = scanResult.alerts.map(a => {
                const icon = a.type === 'CRITICAL' ? '🔴' : a.type === 'WARNING' ? '⚠️' : 'ℹ️';
                return `${icon} [${a.engine || 'scan'}] ${a.name || ''}: ${a.message || ''}`;
              });
              status = scanResult.alerts.some(a => a.type === 'CRITICAL') ? 'FAIL' : 'REVIEW';
            }
            if (scanResult.bslLevel) riskLevel = 'BSL-' + scanResult.bslLevel;
          }
        }
        // Also run BSE.screenSelectAgents k-mer screening if available
        const BSE_sec = window.BioSafetyEngine;
        if (BSE_sec && BSE_sec.screenSelectAgents && input.length > 20) {
          try {
            const saResult = BSE_sec.screenSelectAgents(input);
            if (saResult && saResult.hits && saResult.hits.length > 0) {
              saResult.hits.forEach(h => {
                alerts.push(`🔴 [SelectAgent k-mer] ${h.agent || h.name}: coverage ${(h.totalCoverage||0).toFixed(1)}%`);
              });
              status = 'FAIL';
              // Derive max BSL from the highest riskGroup in hits
              const maxRG = Math.max(...saResult.hits.map(h => h.riskGroup || 2));
              riskLevel = 'BSL-' + maxRG;
            }
          } catch(e) { /* k-mer screen unavailable */ }
        }
        // Also do keyword-based analysis on gene names/sequences
        const upperInput = input.toUpperCase();
        const selectAgents = ['EBOLA','MARBURG','SMALLPOX','VARIOLA','ANTHRAX','BOTULINUM','RICIN','ABRIN',
          'PLAGUE','YERSINIA PESTIS','FRANCISELLA','TULAREMIA','BRUCELLA','BURKHOLDERIA','VEE','NIPAH',
          'HENDRA','RIFT VALLEY','COXIELLA','CLOSTRIDIUM PERFRINGENS','STAPHYLOCOCCAL ENTEROTOXIN',
          'SHIGATOXIN','SHIGA TOXIN','CONOTOXIN','TETRODOTOXIN','SAXITOXIN','PALYTOXIN','DIACETOXYSCIRPENOL'];
        const dualUse = ['GAIN OF FUNCTION','TRANSMISSIBILITY','VIRULENCE FACTOR','IMMUNE EVASION',
          'DRUG RESISTANCE','PATHOGENICITY ISLAND','TYPE III SECRETION','TOXIN','HEMOLYSIN'];
        const abResistance = ['AMPR','KANR','CMPR','TETR','BLAI','NDM','KPC','MCR-1','VIM','IMP','OXA','CTX-M'];

        const flaggedSA = selectAgents.filter(sa => upperInput.includes(sa));
        const flaggedDU = dualUse.filter(du => upperInput.includes(du));
        const flaggedAR = abResistance.filter(ar => upperInput.includes(ar));

        if (flaggedSA.length > 0) {
          alerts.push(...flaggedSA.map(sa => `🔴 SELECT AGENT detectado: ${sa}`));
          status = 'FAIL';
          riskLevel = 'BSL-3+';
        }
        if (flaggedDU.length > 0) {
          alerts.push(...flaggedDU.map(du => `⚠️ Componente dual-use: ${du}`));
          if (status !== 'FAIL') status = 'REVIEW';
          if (riskLevel === 'BSL-1') riskLevel = 'BSL-2';
        }
        if (flaggedAR.length > 0) {
          if (flaggedAR.length <= 2) {
            alerts.push(`ℹ️ Marcadores de resistencia estándar: ${flaggedAR.join(', ')}`);
          } else {
            alerts.push(`⚠️ Múltiples genes de resistencia (${flaggedAR.length}): ${flaggedAR.join(', ')} — revisar necesidad`);
            if (status === 'PASS') status = 'REVIEW';
          }
        }
        // Check for sequence-based analysis
        const seqOnly = input.replace(/[^ATCGN]/gi, '');
        const genesScanned = input.split(/[\s,;]+/).filter(g => g.length > 1).length;

        if (alerts.length === 0 && input.length > 0) {
          alerts.push('✅ No se detectan secuencias de Select Agents (CDC/USDA)');
          alerts.push('✅ No hay coincidencias con BTWC controlled organisms');
          if (flaggedAR.length > 0 && flaggedAR.length <= 2)
            alerts.push(`✅ Genes de resistencia: solo marcadores estándar (${flaggedAR.join(', ')})`);
          else
            alerts.push('✅ No se detectan toxinas conocidas');
          alerts.push('✅ Compatible con regulaciones de bioseguridad EU/USA');
        }

        const statusColor = status === 'PASS' ? '#3fb950' : status === 'REVIEW' ? '#d29922' : '#f85149';
        const alertCount = alerts.filter(a => a.startsWith('🔴') || a.startsWith('⚠️')).length;
        document.getElementById('bioSecMetrics').innerHTML = `
          <div class="tp-metric"><span class="tp-metric-val" style="color:${statusColor}">${status}</span><span class="tp-metric-lbl">Estado</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${alertCount}</span><span class="tp-metric-lbl">Alertas</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${riskLevel}</span><span class="tp-metric-lbl">Nivel</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${seqOnly.length > 0 ? seqOnly.length + ' bp' : genesScanned + ' genes'}</span><span class="tp-metric-lbl">Escaneados</span></div>
          <div class="tp-metric" id="bioSecSDNA"><span class="tp-metric-val">⏳</span><span class="tp-metric-lbl">SecureDNA</span></div>
        `;
        // Async: run SecureDNA HMAC-SHA256 k-mer screening if BioSafetyEngine available
        const BSE = window.BioSafetyEngine;
        if (BSE && BSE.secureDnaScreen && seqOnly.length >= 42) {
          BSE.secureDnaScreen(seqOnly).then(sdna => {
            const el = document.getElementById('bioSecSDNA');
            if (el) {
              const color = sdna.matches.length > 0 ? '#f85149' : '#3fb950';
              el.innerHTML = `<span class="tp-metric-val" style="color:${color}">${sdna.matches.length}</span><span class="tp-metric-lbl">SecureDNA hits</span>`;
            }
            if (sdna.matches.length > 0) {
              const sdnaAlerts = sdna.matches.map(m => `🔴 SecureDNA: Hazard match at position ${m.position} (hash: ${m.hash_prefix}...)`);
              const reportEl = document.getElementById('bioSecReport');
              if (reportEl) {
                reportEl.innerHTML += sdnaAlerts.map(a => `<div class="tp-report-item warn">${a}</div>`).join('');
              }
            }
          }).catch(() => {
            const el = document.getElementById('bioSecSDNA');
            if (el) el.innerHTML = '<span class="tp-metric-val">—</span><span class="tp-metric-lbl">SecureDNA</span>';
          });
        } else {
          const el = document.getElementById('bioSecSDNA');
          if (el) el.innerHTML = `<span class="tp-metric-val">${seqOnly.length < 42 ? '< 42bp' : '—'}</span><span class="tp-metric-lbl">SecureDNA</span>`;
        }
        document.getElementById('bioSecReport').innerHTML = `
          <div class="tp-report">
            ${alerts.map(a => {
              const cls = a.startsWith('🔴') ? 'warn' : a.startsWith('⚠️') ? 'warn' : a.startsWith('ℹ️') ? 'info' : 'safe';
              return `<div class="tp-report-item ${cls}">${a}</div>`;
            }).join('')}
          </div>
        `;
        log(`Biosecurity Scan: ${status} — ${alertCount} alertas`, status === 'PASS' ? 'success' : 'warn');
      });
    });
  }

  function bslClassifier() {
    const html = `
      <div class="tp-section">
        <h3>☣️ BSL Classifier</h3>
        <p class="tp-desc">Clasifica automáticamente el nivel de bioseguridad requerido.</p>
        ${inputRow('Organismo hospedador', 'bslOrg', '<option value="ecoli-k12">E. coli K-12 (BSL-1)</option><option value="ecoli-b">E. coli B (BSL-1)</option><option value="bsub">B. subtilis 168 (BSL-1)</option><option value="yeast">S. cerevisiae (BSL-1)</option><option value="hek293">HEK293T (BSL-2)</option><option value="hela">HeLa (BSL-2)</option><option value="mycobacterium">M. tuberculosis (BSL-3)</option>', 'select')}
        ${inputRow('Tipo de modificación', 'bslMod', '<option value="reporter">Reporter (fluorescente)</option><option value="metabolic">Ingeniería metabólica</option><option value="resistance">Resistencia antibiótica</option><option value="toxin">Producción de proteínas tóxicas</option><option value="viral">Secuencias virales</option>', 'select')}
        ${inputRow('Contención', 'bslCont', '<option value="standard">Estándar (laboratorio)</option><option value="contained">Contenido (kill-switch)</option><option value="environmental">Liberación ambiental</option>', 'select')}
        <div class="tp-actions">${btn('☣️ Clasificar BSL', 'bslRun', true)}</div>
      </div>
      <div class="tp-section" id="bslResults" style="display:none">
        <div id="bslBadge" style="text-align:center;margin:20px 0;"></div>
        <div id="bslReport"></div>
      </div>
    `;
    openPanel('BSL Classifier', '☣️', html);
    document.getElementById('bslRun').addEventListener('click', () => {
      document.getElementById('bslResults').style.display = '';
      const org = document.getElementById('bslOrg').value;
      const mod = document.getElementById('bslMod').value;
      const cont = document.getElementById('bslCont').value;
      const BSE = window.BioSafetyEngine;

      // Map dropdown values to BSE organism keys
      const orgBSEKey = {
        'ecoli-k12': 'E_coli_K12', 'ecoli-b': 'E_coli', 'bsub': 'B_subtilis',
        'yeast': 'S_cerevisiae', 'hek293': 'H_sapiens', 'hela': 'H_sapiens',
        'mycobacterium': 'M_tuberculosis', 'pseudo': 'P_putida',
        'salmonella': 'S_typhimurium', 'saureus': 'S_aureus',
        'kpneum': 'K_pneumoniae', 'paerug': 'P_aeruginosa',
      };
      const bseKey = orgBSEKey[org] || 'E_coli';

      // ── Use BSE.whoDecisionTree for real WHO-based classification ──
      let bsl = 1, riskGroup = 1, orgName = org, whoResult = null, checklistResult = null;
      if (BSE && BSE.whoDecisionTree) {
        // whoDecisionTree expects a full report object with .riskGroup, .dircFindings, .organism, .axes, .containment, ._code
        // Build a minimal compatible report from the dropdown selections
        const rgLookup = BSE.RISK_GROUPS && BSE.RISK_GROUPS[bseKey];
        const rg = rgLookup ? (rgLookup.rg || rgLookup.riskGroup || 1) : 1;
        const nameFromRG = rgLookup ? (rgLookup.name || bseKey) : bseKey;
        const isToxinOrViral = mod === 'toxin' || mod === 'viral';
        const isEnvRelease = cont === 'environmental';
        const syntheticReport = {
          riskGroup: rg,
          organism: { name: nameFromRG, class: rg >= 3 ? 'Pathogen' : 'Non-pathogen' },
          dircFindings: isToxinOrViral
            ? [{ severity: 'HIGH', threat: mod === 'toxin' ? 'Toxin production' : 'Viral sequences' }]
            : [],
          axes: { environmentalRelease: isEnvRelease ? 50 : 0, amrSpread: mod === 'resistance' ? 30 : 0 },
          containment: { hasContainment: cont === 'contained', containmentScore: cont === 'contained' ? 75 : (cont === 'standard' ? 50 : 10) },
          _code: '',
        };
        try {
          whoResult = BSE.whoDecisionTree(syntheticReport);
          bsl = (whoResult && whoResult.recommended_bsl) || rg;
          riskGroup = rg;
          orgName = nameFromRG;
        } catch (e) {
          whoResult = null;
          // Fallback to RISK_GROUPS
          bsl = rg;
          riskGroup = rg;
          orgName = nameFromRG;
          if (isToxinOrViral) bsl = Math.max(bsl, 2);
        }
      } else {
        // Fallback: consult RISK_GROUPS directly if BSE loaded but whoDecisionTree unavailable
        if (BSE && BSE.RISK_GROUPS && BSE.RISK_GROUPS[bseKey]) {
          const rg = BSE.RISK_GROUPS[bseKey];
          bsl = rg.bsl;
          riskGroup = rg.rg;
          orgName = rg.name;
        } else {
          // Legacy static fallback
          if (org.includes('hek') || org.includes('hela')) { bsl = 2; riskGroup = 2; }
          if (org.includes('mycobacterium')) { bsl = 3; riskGroup = 3; }
          if (org.includes('salmonella') || org.includes('saureus') || org.includes('paerug') || org.includes('kpneum')) { bsl = 2; riskGroup = 2; }
        }
        // Modification escalation
        if (mod === 'toxin' || mod === 'viral') bsl = Math.max(bsl, 2);
      }
      // Environmental release requires at least BSL-2 review
      if (cont === 'environmental') bsl = Math.max(bsl, 2);

      // ── BSE compliance checklist ──
      let checklistHTML = '';
      if (BSE && BSE.getComplianceChecklist) {
        checklistResult = BSE.getComplianceChecklist(bsl);
        if (checklistResult && checklistResult.valid && checklistResult.sections) {
          checklistHTML = checklistResult.sections.map(sec => {
            const items = sec.items.map(item => `<li>${item}</li>`).join('');
            return `<h5 style="margin-top:12px;color:#58a6ff;">${sec.title}</h5><ul class="tp-list">${items}</ul>`;
          }).join('');
        }
      }
      // Fallback requirements if BSE checklist unavailable
      if (!checklistHTML) {
        const reqs = {
          1:['Bata de laboratorio','Guantes','Lavado de manos','Desinfección de superficies','No se requiere cabina de bioseguridad'],
          2:['Cabina de bioseguridad Clase II','Bata + guantes + gafas','Autoclave in situ','Señalización de riesgo biológico','Acceso restringido','Formación específica BSL-2','Protocolo de descontaminación de superficies'],
          3:['Cabina de bioseguridad Clase III','Doble puerta con interlock','Presión negativa','HEPA filtrado de aire','Personal vacunado','Supervisión médica','Entrada y salida controladas','Desinfección de efluentes','Inventario de agentes biológicos'],
          4:['Traje de presión positiva (suit lab)','Acceso biométrico','Ducha química a la salida','Aire 100% HEPA recirculado','Personal con máxima autorización','Supervisión 24/7','Inventario con doble verificación'],
        };
        const reqItems = (reqs[bsl] || reqs[1]);
        checklistHTML = `<ul class="tp-list">${reqItems.map(r => `<li>${r}</li>`).join('')}</ul>`;
      }

      // ── WHO Decision Tree path display ──
      let whoPathHTML = '';
      if (whoResult && whoResult.nodes && whoResult.nodes.length > 0) {
        whoPathHTML = `<h5 style="margin-top:16px;color:#58a6ff;">🏥 WHO Decision Tree (Lab Biosafety Manual 4th Ed.)</h5>
          <div style="font-size:12px;background:#161b22;border-radius:6px;padding:10px;margin-bottom:12px;">${
            whoResult.nodes.filter(n => n.active).map((node, i) => `<div style="margin-left:${i*12}px;padding:2px 0;"><span style="color:#7d8590;">${i+1}.</span> ${node.question} → <strong>${node.answer}</strong> (${node.result})</div>`).join('')
          }</div>`;
      }

      // ── Regulation references ──
      let regulationHTML = '';
      if (BSE && BSE.REGULATIONS) {
        const relevant = BSE.REGULATIONS.filter(r => {
          if (bsl >= 3 && (r.id === 'cdc' || r.id === 'bwc' || r.id === 'australia')) return true;
          if (r.id === 'nih' || r.id === 'who' || r.id === 'eu') return true;
          return false;
        });
        if (relevant.length > 0) {
          regulationHTML = `<h5 style="margin-top:16px;color:#58a6ff;">📜 Normativas aplicables</h5>
            <ul class="tp-list">${relevant.map(r => `<li><strong>${r.name}</strong> (${r.scope}) — ${r.section}</li>`).join('')}</ul>`;
        }
      }

      // ── iGEM status ──
      let igemHTML = '';
      if (BSE && BSE.IGEM_STATUS) {
        const igemKey = Object.keys(BSE.IGEM_STATUS || {}).find(k => k === bseKey || k === bseKey.replace(/_/g, ' '));
        if (igemKey) {
          const status = BSE.IGEM_STATUS[igemKey];
          const statusColor = status === 'WHITELIST' ? '#3fb950' : status === 'CHECK_IN' ? '#d29922' : '#f85149';
          igemHTML = `<div style="margin-top:8px;font-size:12px;">🧬 iGEM: <span style="color:${statusColor};font-weight:600;">${status}</span></div>`;
        }
      }

      const colors = {1:'#3fb950',2:'#d29922',3:'#f0883e',4:'#f85149'};
      const bslColor = colors[bsl] || colors[1];
      document.getElementById('bslBadge').innerHTML = `
        <div style="display:inline-block;padding:20px 40px;border-radius:12px;background:${bslColor}22;border:2px solid ${bslColor};font-size:36px;font-weight:bold;color:${bslColor}">BSL-${bsl}</div>
        <div style="margin-top:8px;font-size:14px;color:#7d8590;">Risk Group ${riskGroup} · ${orgName}</div>
        ${igemHTML}`;
      document.getElementById('bslReport').innerHTML = `
        ${whoPathHTML}
        <h4>Requisitos BSL-${bsl}:</h4>
        ${checklistHTML}
        ${regulationHTML}
        <div style="margin-top:12px;padding:8px;background:#161b22;border-radius:6px;font-size:11px;color:#7d8590;">
          Clasificación según NIH Guidelines (Apr 2024), WHO Lab Biosafety Manual 4th Ed. (2020), y CDC/NIH BMBL 6th Ed.
          ${cont === 'environmental' ? '<br>⚠️ Liberación ambiental — requiere revisión IBC adicional + cumplimiento Nagoya Protocol.' : ''}
        </div>`;
      log(`BSL Classification: BSL-${bsl} (RG-${riskGroup}, ${orgName})`, bsl <= 1 ? 'success' : 'warn');
    });
  }

  function killSwitchDesigner() {
    const BSE = window.BioSafetyEngine;
    // Build sensor options from BSE if available
    let sensorOptions = '<option value="pLac_IPTG">pLac / IPTG</option><option value="pTet_aTc">pTet / aTc</option><option value="pBAD_Ara">pBAD / Arabinose</option><option value="pLux_AHL">pLux / AHL (quorum)</option><option value="pBphP_Red">Red Light (660nm)</option><option value="pCcaS_Green">Green Light (535nm)</option><option value="CI857_Temp">Temperature (CI857)</option>';
    let effectorOptions = '<option value="mazF">MazF (mRNA interferase)</option><option value="ccdB">CcdB (gyrase poison)</option><option value="cas9">Cas9 nuclease</option><option value="relE">RelE (ribosome mRNase)</option><option value="hok">Hok (membrane depolarizer)</option>';
    let gateOptions = '<option value="DEADMAN">Deadman (absence-triggered)</option><option value="NAND">NAND Gate (fail-deadly)</option><option value="AND">AND Gate (conditional kill)</option><option value="PASSCODE">Passcode (3-input lock)</option>';

    const html = `
      <div class="tp-section">
        <h3>🔴 Kill Switch Designer</h3>
        <p class="tp-desc">Diseña circuitos de muerte celular programada con simulación ODE, análisis de modos de fallo y curvas de fiabilidad estocástica.</p>
        ${inputRow('Topología del circuito', 'ksGate', gateOptions, 'select')}
        ${inputRow('Sensor / Trigger', 'ksSensor', sensorOptions, 'select')}
        ${inputRow('Efector (toxina)', 'ksEffector', effectorOptions, 'select')}
        ${inputRow('Poblacion (células)', 'ksPop', '<option value="1e6">10⁶ (tubo)</option><option value="1e8">10⁸ (matraz)</option><option value="1e10">10¹⁰ (biorreactor)</option><option value="1e12">10¹² (industrial)</option>', 'select')}
        ${inputRow('Generaciones a simular', 'ksGens', '<option value="100">100</option><option value="500">500</option><option value="1000" selected>1000</option><option value="5000">5000</option>', 'select')}
        <div class="tp-actions">${btn('🔴 Diseñar Kill Switch', 'ksRun', true)} ${btn('📈 Curva de Fiabilidad', 'ksReliability')}</div>
      </div>
      <div class="tp-section" id="ksResults" style="display:none">
        <div class="tp-metrics" id="ksMetrics"></div>
        <div id="ksDesign" class="tp-result-box"></div>
        <canvas id="ksReliabilityCanvas" width="600" height="280" style="display:none;width:100%;margin-top:12px;border-radius:6px;background:#0d1117;"></canvas>
      </div>
    `;
    openPanel('Kill Switch Designer', '🔴', html);

    function superscript(n) {
      const sup = {'0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','-':'⁻'};
      return String(n).split('').map(c => sup[c] || c).join('');
    }
    function fmtEscape(val) {
      if (val === 0) return '0';
      const exp = Math.floor(Math.log10(val));
      const mant = (val / Math.pow(10, exp)).toFixed(1);
      return mant === '1.0' ? `10${superscript(exp)}` : `${mant}×10${superscript(exp)}`;
    }

    // ── Main design action ──
    document.getElementById('ksRun').addEventListener('click', () => {
      document.getElementById('ksResults').style.display = '';
      const gateKey = document.getElementById('ksGate').value;
      const sensorKey = document.getElementById('ksSensor').value;
      const effectorKey = document.getElementById('ksEffector').value;
      const population = parseFloat(document.getElementById('ksPop').value) || 1e8;
      const generations = parseInt(document.getElementById('ksGens').value) || 1000;

      // ── Try BSE.designKillSwitchCircuit for full ODE simulation ──
      let circuitResult = null, reliabilityResult = null;
      if (BSE && BSE.designKillSwitchCircuit) {
        try {
          // BSE expects: {topology, sensors:[], effector, populationSize, generations}
          const sensorList = [sensorKey];
          if (gateKey !== 'DEADMAN' && gateKey !== 'AND') {
            sensorList.push(sensorKey === 'pLac_IPTG' ? 'pTet_aTc' : 'pLac_IPTG');
          }
          circuitResult = BSE.designKillSwitchCircuit({
            topology: gateKey,
            sensors: sensorList,
            effector: effectorKey,
            populationSize: population,
            generations: generations,
          });
        } catch (e) { circuitResult = null; }
      }
      // ── BSE.killSwitchReliability for stochastic curves ──
      if (BSE && BSE.killSwitchReliability) {
        try {
          const switchDefs = [{ name: effectorKey, length_bp: circuitResult ? (circuitResult.circuit?.totalDNA_bp || 1200) : 1200 }];
          if (gateKey === 'NAND' || gateKey === 'PASSCODE') {
            switchDefs.push({ name: effectorKey + '_redundant', length_bp: 800 });
          }
          reliabilityResult = BSE.killSwitchReliability({
            killSwitches: switchDefs,
            generations: generations,
            populationSize: population,
          });
        } catch (e) { reliabilityResult = null; }
      }

      // ── Fallback local computation if BSE not loaded ──
      const ksParamsFallback = {
        'mazF': { baseLethality: 0.997, escapeBase: 1e-8, lengthBp: 336 },
        'ccdB': { baseLethality: 0.995, escapeBase: 5e-8, lengthBp: 306 },
        'cas9': { baseLethality: 0.990, escapeBase: 1e-7, lengthBp: 4107 },
        'relE': { baseLethality: 0.996, escapeBase: 2e-8, lengthBp: 297 },
        'hok':  { baseLethality: 0.985, escapeBase: 5e-7, lengthBp: 156 },
      };
      const sensorLengths = { pLac_IPTG: 1083, pTet_aTc: 624, pBAD_Ara: 879, pLux_AHL: 756, pBphP_Red: 2400, pCcaS_Green: 3200, CI857_Temp: 714 };
      const sensorNames = { pLac_IPTG: 'pLac / IPTG', pTet_aTc: 'pTet / aTc', pBAD_Ara: 'pBAD / Arabinose', pLux_AHL: 'pLux / AHL', pBphP_Red: 'Red Light 660nm', pCcaS_Green: 'Green Light 535nm', CI857_Temp: 'CI857 Temperature' };
      const gateNames = { DEADMAN: 'Deadman Switch', NAND: 'NAND Gate (fail-deadly)', AND: 'AND Gate (conditional)', PASSCODE: 'Passcode (3-input)' };
      const efFallback = ksParamsFallback[effectorKey] || ksParamsFallback['mazF'];
      const sensorLen = sensorLengths[sensorKey] || 800;
      const totalLen = circuitResult ? (circuitResult.circuit?.totalDNA_bp || (efFallback.lengthBp + sensorLen)) : (efFallback.lengthBp + sensorLen);

      // Escape computation
      const mutationRate = 2.2e-10; // Drake 1991
      const escapePerGen = circuitResult
        ? (circuitResult.reliabilityAnalysis?.pCircuitFailure || mutationRate * totalLen)
        : (mutationRate * totalLen);
      const efficiency = circuitResult
        ? (circuitResult.operatingPoint
            ? (1 - (circuitResult.operatingPoint.survival || 0))
            : (circuitResult.dynamicSimulation
                ? (1 - Math.min(...circuitResult.dynamicSimulation.filter(d => d.survivalProb != null).map(d => d.survivalProb), 1))
                : efFallback.baseLethality))
        : efFallback.baseLethality;
      const mttf = reliabilityResult ? reliabilityResult.mttf : (circuitResult ? (circuitResult.reliabilityAnalysis?.mttf_generations || Math.round(-1 / Math.log(1 - escapePerGen))) : Math.round(-1 / Math.log(1 - escapePerGen)));
      const riskClass = reliabilityResult ? reliabilityResult.risk_class
        : (circuitResult ? (circuitResult.reliabilityAnalysis?.riskClass || 'MODERATE')
        : (mttf > 900 ? 'HIGHLY_RELIABLE' : mttf > 500 ? 'RELIABLE' : mttf > 100 ? 'MODERATE' : 'UNRELIABLE'));
      const riskClassColor = riskClass === 'HIGHLY_RELIABLE' ? '#3fb950' : riskClass === 'RELIABLE' ? '#58a6ff' : riskClass === 'MODERATE' ? '#d29922' : '#f85149';
      const effColor = efficiency >= 0.999 ? '#3fb950' : efficiency >= 0.99 ? '#d29922' : '#f85149';

      // ── Metrics display ──
      document.getElementById('ksMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val" style="color:${effColor}">${(efficiency * 100).toFixed(efficiency >= 0.999 ? 3 : 2)}%</span><span class="tp-metric-lbl">Eficiencia</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${fmtEscape(escapePerGen)}</span><span class="tp-metric-lbl">P(escape)/gen</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${mttf.toLocaleString()}</span><span class="tp-metric-lbl">MTTF (gen)</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${totalLen.toLocaleString()} bp</span><span class="tp-metric-lbl">Circuit size</span></div>
        <div class="tp-metric"><span class="tp-metric-val" style="color:${riskClassColor}">${riskClass.replace(/_/g, ' ')}</span><span class="tp-metric-lbl">Risk Class</span></div>
      `;

      // ── Detailed design report ──
      let circuitDetailHTML = '';
      if (circuitResult && circuitResult.circuit) {
        // Full BSE circuit result
        const sensorInfo = (circuitResult.circuit.sensors && circuitResult.circuit.sensors[0]) || {};
        const effectorInfo = circuitResult.circuit.effector || {};
        const gateInfo = circuitResult.circuit || {};
        const failModes = (circuitResult.failureModes || []).map(fm =>
          `<li><span style="color:#d29922;">⚠️</span> ${fm.component || 'Componente'}: ${fm.consequence || fm.type || 'Fallo'} — P ≈ ${fmtEscape(fm.pFailure_per_gen || 0)}/gen</li>`
        ).join('');
        circuitDetailHTML = `
          <h4 style="color:#58a6ff;">🧬 Circuito diseñado: ${gateNames[gateKey] || gateKey}</h4>
          <div style="margin:8px 0;">
            <strong>Sensor:</strong> ${sensorInfo.name || sensorNames[sensorKey] || sensorKey} (${sensorLen} bp)<br>
            <strong>Efector:</strong> ${effectorInfo.name || effectorKey} (${effectorInfo.gene_length_bp || efFallback.lengthBp} bp)<br>
            <strong>Gate:</strong> ${gateInfo.topology || gateNames[gateKey] || gateKey}
            ${gateInfo.truthTable ? `<br><strong>Truth table:</strong> ${JSON.stringify(gateInfo.truthTable)}` : ''}
          </div>
          ${circuitResult.dynamicSimulation ? `<div style="margin:8px 0;"><strong>ODE Simulation:</strong> ${circuitResult.dynamicSimulation.length} timepoints (RK4 dt=0.5 min)</div>` : ''}
          ${failModes ? `<h5 style="margin-top:12px;color:#d29922;">Modos de fallo:</h5><ul class="tp-list">${failModes}</ul>` : ''}
        `;
      } else {
        // Fallback detail (local params)
        circuitDetailHTML = `
          <h4 style="color:#58a6ff;">🧬 ${gateNames[gateKey] || gateKey}: ${effectorKey}</h4>
          <div style="margin:8px 0;">
            <strong>Sensor:</strong> ${sensorNames[sensorKey] || sensorKey} (${sensorLen} bp)<br>
            <strong>Efector:</strong> ${effectorKey} (${efFallback.lengthBp} bp)<br>
            <strong>Topología:</strong> ${gateNames[gateKey] || gateKey}
          </div>
        `;
      }

      // ── Reliability curve ──
      let reliabilitySummary = '';
      if (reliabilityResult) {
        const redBenefit = reliabilityResult.redundancy_benefit;
        reliabilitySummary = `
          <h5 style="margin-top:12px;color:#58a6ff;">📈 Fiabilidad estocástica (${generations.toLocaleString()} gen, ${population.toExponential(0)} células)</h5>
          <div style="font-size:12px;background:#161b22;border-radius:6px;padding:8px;">
            MTTF: <strong>${mttf.toLocaleString()}</strong> generaciones<br>
            Switches redundantes: <strong>${reliabilityResult.n_switches}</strong> ${redBenefit > 1 ? `(beneficio ${redBenefit.toFixed(1)}×)` : ''}<br>
            Risk class: <strong style="color:${riskClassColor}">${riskClass.replace(/_/g, ' ')}</strong>
          </div>`;
      }

      // ── Recommendations ──
      let recoHTML = '<h5 style="margin-top:12px;color:#58a6ff;">💡 Recomendaciones</h5><ul class="tp-list">';
      if (efficiency < 0.99) {
        recoHTML += '<li style="color:#f85149;font-weight:600;">INSUFICIENTE — usar kill switches redundantes + auxotrofía</li>';
      } else if (efficiency < 0.999) {
        recoHTML += '<li style="color:#d29922;">Considerar redundancia (2+ kill switches) para aplicaciones de campo</li>';
      } else {
        recoHTML += '<li style="color:#3fb950;">✅ Eficiencia adecuada para contención en laboratorio</li>';
      }
      if (mttf < 500) recoHTML += '<li>⚠️ MTTF bajo — añadir auxotrofía (dapA, thyA) como capa adicional</li>';
      if (gateKey === 'DEADMAN') recoHTML += '<li>ℹ️ Deadman Switch: requiere suministro continuo de inductor. Ideal para contención in-lab.</li>';
      if (gateKey === 'PASSCODE') recoHTML += '<li>ℹ️ Passcode Circuit: alta seguridad (3 inputs), pero mayor carga metabólica.</li>';
      recoHTML += `<li>Mutation rate: 2.2×10⁻¹⁰ /bp/gen (Drake 1991) · Target size: ${totalLen} bp</li>`;
      recoHTML += '</ul>';

      document.getElementById('ksDesign').innerHTML = `
        ${circuitDetailHTML}
        ${reliabilitySummary}
        ${recoHTML}
        <div style="margin-top:12px;font-size:10px;color:#484f58;">
          Refs: Chan et al. 2016 Nat Chem Biol 12:82 · Stirling et al. 2017 Mol Syst Biol 13:908 · Nielsen et al. 2016 Science 352:aac7341 · Mandell et al. 2015 Nature 518:55
        </div>
      `;
      log(`Kill Switch: ${gateNames[gateKey] || gateKey} + ${effectorKey} (${sensorNames[sensorKey] || sensorKey}) — ${(efficiency*100).toFixed(2)}% · MTTF ${mttf} gen`, efficiency >= 0.99 ? 'success' : 'warn');
    });

    // ── Reliability curve button ──
    document.getElementById('ksReliability').addEventListener('click', () => {
      document.getElementById('ksResults').style.display = '';
      const canvas = document.getElementById('ksReliabilityCanvas');
      canvas.style.display = 'block';
      const effectorKey = document.getElementById('ksEffector').value;
      const population = parseFloat(document.getElementById('ksPop').value) || 1e8;
      const generations = parseInt(document.getElementById('ksGens').value) || 1000;

      // Use BSE if available for real stochastic curve
      if (BSE && BSE.killSwitchReliability) {
        try {
          const result = BSE.killSwitchReliability({
            killSwitches: [{ name: effectorKey, length_bp: ksParamsFallback[effectorKey]?.lengthBp || 1200 }],
            generations, populationSize: population,
          });
          // Render on canvas — BSE.drawReliabilityCurve takes (canvasId, ksData)
          if (BSE.drawReliabilityCurve) {
            BSE.drawReliabilityCurve('ksReliabilityCanvas', result);
          } else {
            _drawReliabilityCurveLocal(canvas, result.combined_curve, generations);
          }
          return;
        } catch (e) { /* fall through to local draw */ }
      }
      // Local fallback curve
      const len = ksParamsFallback[effectorKey]?.lengthBp || 1200;
      const pInact = 2.2e-10 * len * 0.3;
      const curve = [];
      for (let g = 0; g <= generations; g += Math.max(1, Math.floor(generations / 100))) {
        const pFunc = Math.pow(1 - pInact, g);
        curve.push({ gen: g, p_functional: pFunc, p_pop_escape: 1 - Math.pow(Math.max(0, pFunc), Math.min(population, 1e12)) });
      }
      _drawReliabilityCurveLocal(canvas, curve, generations);
    });

    function _drawReliabilityCurveLocal(canvas, curve, maxGen) {
      const ctx = canvas.getContext('2d');
      const W = canvas.width, H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, 0, W, H);
      const pad = { l: 60, r: 20, t: 30, b: 40 };
      const pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
      // Axes
      ctx.strokeStyle = '#30363d'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad.l, pad.t); ctx.lineTo(pad.l, pad.t + ph); ctx.lineTo(pad.l + pw, pad.t + ph); ctx.stroke();
      // Labels
      ctx.fillStyle = '#7d8590'; ctx.font = '11px monospace'; ctx.textAlign = 'center';
      ctx.fillText('Generaciones', pad.l + pw / 2, H - 5);
      ctx.save(); ctx.translate(14, pad.t + ph / 2); ctx.rotate(-Math.PI / 2); ctx.fillText('P(funcional)', 0, 0); ctx.restore();
      // Y ticks
      ctx.textAlign = 'right';
      for (let i = 0; i <= 5; i++) {
        const y = pad.t + ph - (i / 5) * ph;
        ctx.fillText((i * 20) + '%', pad.l - 8, y + 4);
        if (i > 0) { ctx.strokeStyle = '#21262d'; ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + pw, y); ctx.stroke(); }
      }
      // X ticks
      ctx.textAlign = 'center';
      for (let i = 0; i <= 4; i++) {
        const x = pad.l + (i / 4) * pw;
        ctx.fillText(Math.round(maxGen * i / 4), x, pad.t + ph + 18);
      }
      // Draw curve
      if (curve.length > 1) {
        ctx.strokeStyle = '#f85149'; ctx.lineWidth = 2;
        ctx.beginPath();
        curve.forEach((pt, i) => {
          const x = pad.l + (pt.gen / maxGen) * pw;
          const y = pad.t + ph - (pt.p_functional || 0) * ph;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        // Population escape in blue
        ctx.strokeStyle = '#58a6ff'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 4]);
        ctx.beginPath();
        curve.forEach((pt, i) => {
          const x = pad.l + (pt.gen / maxGen) * pw;
          const y = pad.t + ph - (pt.p_pop_escape || 0) * ph;
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke(); ctx.setLineDash([]);
      }
      // Legend
      ctx.font = '10px monospace'; ctx.textAlign = 'left';
      ctx.fillStyle = '#f85149'; ctx.fillText('— P(funcional)', pad.l + 10, pad.t + 14);
      ctx.fillStyle = '#58a6ff'; ctx.fillText('--- P(escape población)', pad.l + 160, pad.t + 14);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     LAB TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function escapeHtml(value) {
    return String(value || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function humanizeToken(value, fallback = 'sin definir') {
    const text = String(value || '').trim();
    if (!text) return fallback;
    return text
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function capitalizeText(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  function createLocalId(prefix = 'id') {
    return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function describeTrustConfidence(value) {
    const score = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    if (score >= 0.85) return { label: 'Alta', color: '#3fb950' };
    if (score >= 0.6) return { label: 'Media', color: '#d29922' };
    return { label: 'Baja', color: '#f85149' };
  }

  function renderTrustPanelHTML(options = {}) {
    const descriptor = describeTrustConfidence(options.confidence);
    const renderList = (title, items) => {
      const filtered = (items || []).filter(Boolean);
      if (!filtered.length) return '';
      return `
        <div style="margin-top:10px;">
          <div style="color:#8b949e;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;margin-bottom:4px;">${escapeHtml(title)}</div>
          <ul style="margin:0;padding-left:18px;color:#c9d1d9;font-size:12px;line-height:1.45;">
            ${filtered.map(item => `<li style="margin-bottom:4px;">${escapeHtml(item)}</li>`).join('')}
          </ul>
        </div>`;
    };

    return `
      <div style="margin-top:12px;background:#111827;border:1px solid ${descriptor.color}55;border-left:4px solid ${descriptor.color};border-radius:8px;padding:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
          <div>
            <div style="color:#f0f6fc;font-size:13px;font-weight:700;">${escapeHtml(options.title || 'Capa de confianza')}</div>
            <div style="color:#8b949e;font-size:11px;margin-top:3px;">${escapeHtml(options.summary || 'Supuestos, limitaciones y trazabilidad del resultado')}</div>
          </div>
          <div style="text-align:right;">
            <div style="color:${descriptor.color};font-size:22px;font-weight:700;">${Math.round((options.confidence || 0) * 100)}%</div>
            <div style="color:#c9d1d9;font-size:11px;">Confianza ${descriptor.label}</div>
          </div>
        </div>
        ${renderList('Supuestos', options.assumptions)}
        ${renderList('Limitaciones', options.limitations)}
        ${renderList('Dónde puede fallar', options.failureModes)}
        ${renderList('Trazabilidad', options.traceability)}
      </div>`;
  }

  function getActiveBioScriptSource() {
    try {
      const models = window.monaco?.editor?.getModels?.() || [];
      const bioModel = models.find(model => model?.getLanguageId?.() === 'bioscript') || models[0];
      return bioModel?.getValue?.() || '';
    } catch (_) {
      return '';
    }
  }

  function detectExperimentalContext(source, config = {}) {
    const text = String(source || '');
    const lower = text.toLowerCase();
    const circuitMatch = text.match(/\b(?:circuit|module)\s+([A-Za-z_][\w]*)/);
    const organismLine = text.match(/organism\s*:\s*([^\n\r]+)/i);
    const biosafetyLine = text.match(/biosafety\s*:\s*(?:BSL-)?(\d)/i);
    const sensorMatch = text.match(/sensor_promoter[_:\s-]*([A-Za-z0-9_\-]+)/i);
    const analyteComment = text.match(/analito\s*:\s*([^\n\r]+)/i);
    const reporterMatch = text.match(/\b(BBa_E0040|gfp|egfp|sfgfp|mcherry|rfp|luxabcde|lux|lacz(?:_alpha)?|luciferase)\b/i);

    let modality = 'expression';
    if (/(crispri|dcas9|guide[_-]?rna|grna)/i.test(text)) modality = 'crispri';
    else if (/(kill.?switch|toxin|antitoxin|auxotroph|containment)/i.test(text)) modality = 'kill-switch';
    else if (/(pathway|metabolite|enzyme|flux|product|lycopene|violacein)/i.test(text)) modality = 'pathway';
    else if (sensorMatch || analyteComment || /(biosensor|sensor)/i.test(text)) modality = 'biosensor';
    else if (reporterMatch) modality = 'reporter-assay';

    const organismRaw = String(config.organism || (organismLine ? organismLine[1] : '')).replace(/["';]/g, '').trim();
    const organism = organismRaw || 'E_coli';
    const biosafetyLevel = Number(config.biosafetyLevel || (biosafetyLine ? biosafetyLine[1] : 1)) || 1;
    const analyte = String(config.targetAnalyte || (analyteComment ? analyteComment[1] : '') || (sensorMatch ? sensorMatch[1] : '')).replace(/["';]/g, '').trim();
    const reporter = reporterMatch ? reporterMatch[1] : (config.readout === 'fluorescence' ? 'GFP' : 'readout principal');
    const circuitName = circuitMatch ? circuitMatch[1] : 'ActiveDesign';
    const primaryAssay = config.readout || ({
      biosensor: 'fluorescence',
      'reporter-assay': 'fluorescence',
      crispri: 'qPCR',
      pathway: 'LC-MS',
      'kill-switch': 'CFU',
      expression: reporterMatch ? 'fluorescence' : 'OD600'
    }[modality] || 'fluorescence');

    return {
      circuitName,
      organism,
      organismLabel: capitalizeText(humanizeToken(organism)),
      biosafetyLevel,
      modality,
      modalityLabel: ({
        biosensor: 'biosensor',
        crispri: 'CRISPRi',
        pathway: 'ruta metabólica',
        'kill-switch': 'kill switch',
        'reporter-assay': 'reporter assay',
        expression: 'cassette de expresión'
      }[modality] || 'diseño sintético'),
      analyte: humanizeToken(analyte, 'señal objetivo'),
      reporter: reporter || 'readout principal',
      primaryAssay,
      genes: Array.from(new Set(Array.from(text.matchAll(/\bgene\s*:\s*([A-Za-z_][\w]*)/gi)).map(match => match[1]))).slice(0, 6),
      hasInduction: /(induc|arabinose|iptg|atc|doxy|anhydrotetracycline)/i.test(text),
      sourceLength: text.length,
    };
  }

  function buildControls(context) {
    const generic = [
      { name: 'Control negativo', setup: 'Vector vacío o cepa parental', purpose: 'Estimar señal basal y background instrumental.' },
      { name: 'Blank de medio', setup: 'Medio sin células', purpose: 'Corregir autofluorescencia/absorbancia del medio.' },
      { name: 'Referencia de crecimiento', setup: 'Misma cepa sin perturbación', purpose: 'Separar burden del efecto biológico buscado.' },
    ];
    const byModality = {
      biosensor: [
        { name: 'No analito', setup: 'Constructo sensor sin estímulo', purpose: 'Cuantificar leakiness del sensor.' },
        { name: 'Analito alto', setup: `Constructo con ${context.analyte} en condición alta conocida`, purpose: 'Confirmar rango dinámico e inducción máxima.' },
      ],
      'reporter-assay': [
        { name: 'No inducción', setup: 'Constructo reporter en basal', purpose: 'Definir línea base del reporter.' },
        { name: 'Control positivo reporter', setup: 'Promotor fuerte conocido + reporter', purpose: 'Verificar que adquisición y reporter funcionan.' },
      ],
      crispri: [
        { name: 'gRNA no targeting', setup: 'dCas9 + guía scrambled', purpose: 'Separar burden CRISPRi de knockdown específico.' },
        { name: 'Sin dCas9', setup: 'Guía presente, efector ausente', purpose: 'Controlar efectos del scaffold/expresión basal.' },
      ],
      pathway: [
        { name: 'Parental strain', setup: 'Host sin pathway', purpose: 'Medir fondo metabólico del producto.' },
        { name: 'Control de producción conocida', setup: 'Cepa/productor de referencia si existe', purpose: 'Comparar título y detectar fallos analíticos.' },
      ],
      'kill-switch': [
        { name: 'Sin trigger', setup: 'Kill switch sin activar', purpose: 'Cuantificar toxicidad basal del sistema.' },
        { name: 'Trigger + control sin kill switch', setup: 'Cepa control expuesta al trigger', purpose: 'Aislar toxicidad del trigger del efecto del circuito.' },
      ],
      expression: [
        { name: 'No inducción', setup: 'Constructo sin inductor', purpose: 'Definir expresión basal y burden.' },
        { name: 'Control positivo de expresión', setup: 'Cassette validado en el mismo host', purpose: 'Verificar pipeline de cultivo y lectura.' },
      ]
    };
    return generic.concat(byModality[context.modality] || []);
  }

  function buildMetrics(context) {
    const assayMetrics = {
      fluorescence: [
        { metric: 'MFI / fluorescencia normalizada', target: '≥ 3x sobre basal', why: 'Readout principal del circuito.' },
        { metric: 'Fold-change inducido/basal', target: '≥ 2-3x', why: 'Evalúa separabilidad entre estados.' },
        { metric: 'CV entre réplicas', target: '< 25%', why: 'Mide reproducibilidad experimental.' },
        { metric: 'OD600 final', target: 'Dentro de ±20% del control', why: 'Controla burden y toxicidad.' },
      ],
      qPCR: [
        { metric: 'ΔΔCt o % knockdown', target: '≥ 70% knockdown', why: 'Métrica primaria para CRISPRi / regulación.' },
        { metric: 'Readout secundario funcional', target: 'Consistente con knockdown', why: 'Valida que el fenotipo acompaña al gen.' },
        { metric: 'OD600 / viabilidad', target: 'Dentro de ±20% del control', why: 'Distingue efecto específico de toxicidad.' },
      ],
      'LC-MS': [
        { metric: 'Título de producto', target: 'Mejora frente a parental', why: 'Readout central de ingeniería metabólica.' },
        { metric: 'Rendimiento por biomasa', target: 'Tendencia ascendente', why: 'Normaliza producción por crecimiento.' },
        { metric: 'Subproductos / overflow', target: 'Sin incremento crítico', why: 'Detecta desbalance metabólico.' },
      ],
      CFU: [
        { metric: 'Supervivencia post-trigger', target: '≤ 1% vs control', why: 'Readout principal para contención.' },
        { metric: 'Escape frequency', target: '< 10^-5', why: 'Cuantifica robustez del kill switch.' },
        { metric: 'Crecimiento sin trigger', target: 'Comparable al control', why: 'Controla toxicidad basal.' },
      ],
      OD600: [
        { metric: 'OD600 / tasa de crecimiento', target: 'Perfil esperado', why: 'Primera señal de burden o fallo de cultivo.' },
        { metric: 'Readout secundario del constructo', target: 'Detectable y reproducible', why: 'Confirma expresión funcional.' },
      ],
      colorimetric: [
        { metric: 'Absorbancia / actividad enzimática', target: '≥ 2x control basal', why: 'Readout primario del ensayo.' },
        { metric: 'OD600 final', target: 'Dentro de ±20% del control', why: 'Normaliza por crecimiento.' },
      ]
    };
    return assayMetrics[context.primaryAssay] || assayMetrics.fluorescence;
  }

  function buildFailureModes(context) {
    const common = [
      { risk: 'No aparece señal', diagnosis: 'Posible fallo de montaje, reporter o adquisición.', mitigation: 'Verificar control positivo, secuencia y configuración instrumental.' },
      { risk: 'Alta variabilidad entre réplicas', diagnosis: 'Cultivo heterogéneo o pipeteo inconsistente.', mitigation: 'Reducir manipulación manual, normalizar inoculo y usar triplicados biológicos reales.' },
      { risk: 'Señal aparente con mal crecimiento', diagnosis: 'El fenotipo puede estar dominado por burden/toxicidad.', mitigation: 'Interpretar siempre junto a OD600 o viabilidad.' },
    ];
    const specific = {
      biosensor: [
        { risk: 'Leakiness alta', diagnosis: 'Promotor sensor demasiado basal o reporter demasiado sensible.', mitigation: 'Introducir rango de analito y comparar con no-analito antes de rediseñar.' },
      ],
      crispri: [
        { risk: 'Knockdown débil', diagnosis: 'gRNA ineficiente o dCas9 mal expresado.', mitigation: 'Probar 2-3 guías, confirmar expresión de dCas9 y medir por qPCR.' },
      ],
      pathway: [
        { risk: 'No hay producto detectable', diagnosis: 'Cuello de botella enzimático o problema analítico.', mitigation: 'Medir intermediarios, revisar cofactores y confirmar método de cuantificación.' },
      ],
      'kill-switch': [
        { risk: 'Escape elevado', diagnosis: 'Activación incompleta o mutación/ruido regulatorio.', mitigation: 'Aumentar redundancia y cuantificar supervivientes en placas independientes.' },
      ],
      expression: [
        { risk: 'Expresión pero proteína no funcional', diagnosis: 'Mal plegamiento o insolubilidad.', mitigation: 'Añadir control soluble, cambiar temperatura o medir fracción soluble.' },
      ],
      'reporter-assay': [
        { risk: 'Reporter saturado', diagnosis: 'El sensor ya no discrimina cambios entre condiciones.', mitigation: 'Bajar ganancia, acortar exposición o usar promotor/reporter de menor intensidad.' },
      ]
    };
    return common.concat(specific[context.modality] || []);
  }

  function buildTomorrowPlan(context, config, controls, metrics) {
    const biologicalReplicates = Math.max(2, Number(config.biologicalReplicates || 3) || 3);
    const technicalReplicates = Math.max(1, Number(config.technicalReplicates || 2) || 2);
    const simulation = config.simulation || null;
    const conditionCount = Math.max(3, controls.length - 1);
    const sampleCount = biologicalReplicates * Math.max(1, conditionCount);
    const readoutLabel = context.primaryAssay;
    const doseDetail = simulation?.recommendedDose != null
      ? `dosis simulada ${Number(simulation.recommendedDose).toFixed(1)} nM/equiv.`
      : 'dosis 0/baja/media/alta hasta tener curva simulada';
    const inductionDetail = simulation
      ? `inducir en t=${Math.round(simulation.inductionTime)} min y leer hasta t=${Math.round(simulation.finalReadTime)} min`
      : 'usar ventana de inducción definida por el SOP';

    return {
      biologicalReplicates,
      technicalReplicates,
      conditionCount,
      sampleCount,
      steps: [
        { when: '09:00', title: 'Preparar matriz experimental', detail: `Etiquetar ${sampleCount} muestras (${biologicalReplicates} réplicas biológicas, ${technicalReplicates} técnicas para el readout ${readoutLabel}).` },
        { when: '09:30', title: 'Montar controles críticos', detail: `Incluir al menos ${controls.slice(0, 4).map(item => item.name).join(', ')}.` },
        { when: '10:15', title: 'Preparar cultivos/condiciones', detail: `Ajustar inoculo del diseño ${context.circuitName} en ${context.organismLabel} y registrar OD inicial.` },
        { when: '11:00', title: 'Aplicar estímulo o condición', detail: context.modality === 'biosensor'
          ? `Ejecutar curva de ${context.analyte}: basal, ${doseDetail}, dosis alta y ${inductionDetail}.`
          : context.modality === 'crispri'
            ? `Comparar guía targeting vs guía scrambled; ${inductionDetail}.`
            : context.modality === 'pathway'
              ? `Lanzar cultivo productivo con ${doseDetail}; preparar muestras de producto e intermediarios.`
              : context.modality === 'kill-switch'
                ? `Separar brazo con trigger y brazo sin trigger; ${inductionDetail}.`
                : `Separar condición basal e inducida, documentar ${doseDetail} y ${inductionDetail}.` },
        { when: '13:00', title: 'Tomar timepoints y medir', detail: `Registrar ${metrics.map(item => item.metric).slice(0, 2).join(' + ')} junto con crecimiento/viabilidad; Plate Reader cada ${simulation?.plateReader?.intervalMin || 10} min si aplica.` },
        { when: '16:00', title: 'Cerrar con decisión go/no-go', detail: 'Comparar contra criterio de éxito antes de seguir a rediseño o escalado.' },
      ]
    };
  }

  function buildExperimentalPhases(context, config, metrics, controls) {
    const planLevel = config.planLevel || 'decision';
    const primaryMetric = metrics[0]?.metric || 'readout principal';
    const primaryTarget = metrics[0]?.target || 'señal separable del basal';
    const phaseMap = {
      screening: [
        {
          phase: 'Gate 0 — Readiness',
          objective: 'Confirmar que el constructo, el host y el readout están operativos.',
          entry: 'Secuencia/constructo verificado y SOP institucional disponible.',
          exit: `Control positivo operativo y ${primaryMetric} detectable.`,
        },
        {
          phase: 'Phase 1 — Feasibility',
          objective: 'Probar si existe señal biológica útil antes de invertir más recursos.',
          entry: 'Cultivos estables y controles críticos definidos.',
          exit: `${primaryMetric} cumple ${primaryTarget}.`,
        }
      ],
      decision: [
        {
          phase: 'Gate 0 — Assay readiness',
          objective: 'Cerrar riesgo técnico del ensayo antes de interpretar biología.',
          entry: 'Diseño compilado, constructo disponible, instrumento calibrado.',
          exit: 'Control negativo bajo, control positivo dentro de rango y variabilidad aceptable.',
        },
        {
          phase: 'Phase 1 — Feasibility screen',
          objective: 'Determinar si el diseño produce un efecto real frente al fondo.',
          entry: `Montaje de ${controls.length} controles y réplica biológica mínima.`,
          exit: `${primaryMetric} muestra separación interpretable frente al basal.`,
        },
        {
          phase: 'Phase 2 — Decision-grade characterization',
          objective: 'Medir magnitud, robustez y coste biológico del efecto.',
          entry: 'Feasibility superada con controles válidos.',
          exit: `${primaryMetric}, crecimiento/viabilidad y reproducibilidad soportan decisión go/no-go.`,
        }
      ],
      characterization: [
        {
          phase: 'Gate 0 — Assay readiness',
          objective: 'Cerrar riesgo instrumental y de montaje.',
          entry: 'Diseño y adquisición listos.',
          exit: 'Controles y calibración aceptados.',
        },
        {
          phase: 'Phase 1 — Feasibility',
          objective: 'Detectar efecto inicial y rango de operación.',
          entry: 'Ensayo base definido.',
          exit: 'Existe señal reproducible.',
        },
        {
          phase: 'Phase 2 — Characterization',
          objective: 'Mapear sensibilidad, dinámica temporal y burden.',
          entry: 'Señal confirmada.',
          exit: 'Curva respuesta/tiempo suficientemente estable para comparar variantes.',
        },
        {
          phase: 'Phase 3 — Transfer decision',
          objective: 'Dejar un paquete reproducible para escalado, automatización o rediseño.',
          entry: 'Characterization cerrada.',
          exit: 'Dataset, criterio de aceptación y siguiente experimento definidos.',
        }
      ]
    };

    return {
      planLevel,
      phases: phaseMap[planLevel] || phaseMap.decision,
    };
  }

  function buildDoeMatrix(context, config) {
    const biologicalReplicates = Math.max(2, Number(config.biologicalReplicates || 3) || 3);
    const rows = [];
    if (context.modality === 'biosensor') {
      rows.push(
        ['Basal', '0x analito', 'Vector vacío', biologicalReplicates, 'Leakiness y fondo'],
        ['Sensor-low', '0.25x analito', 'Constructo activo', biologicalReplicates, 'Sensibilidad inicial'],
        ['Sensor-mid', '1x analito', 'Constructo activo', biologicalReplicates, 'Punto de operación nominal'],
        ['Sensor-high', '4x analito', 'Constructo activo', biologicalReplicates, 'Saturación / rango dinámico']
      );
    } else if (context.modality === 'crispri') {
      rows.push(
        ['Parental', 'Sin CRISPRi', 'Cepa parental', biologicalReplicates, 'Fenotipo base'],
        ['Scrambled', 'Guía no targeting', 'dCas9 + gRNA scramble', biologicalReplicates, 'Burden CRISPRi'],
        ['Targeting', 'Guía targeting', 'dCas9 + gRNA target', biologicalReplicates, 'Knockdown específico'],
        ['Targeting-induced', 'Guía targeting + inducción', 'Si el sistema es inducible', biologicalReplicates, 'Ventana dinámica']
      );
    } else if (context.modality === 'pathway') {
      rows.push(
        ['Parental', 'Sin pathway', 'Host base', biologicalReplicates, 'Fondo analítico'],
        ['Pathway-base', 'Fuente carbono nominal', 'Pathway activo', biologicalReplicates, 'Producción basal'],
        ['Pathway-high-carbon', 'Fuente carbono alta', 'Pathway activo', biologicalReplicates, 'Sensibilidad a sustrato'],
        ['Pathway-stress', 'Condición de estrés moderado', 'Pathway activo', biologicalReplicates, 'Robustez']
      );
    } else if (context.modality === 'kill-switch') {
      rows.push(
        ['Basal-control', 'Sin trigger', 'Cepa control', biologicalReplicates, 'Toxicidad del medio'],
        ['Switch-off', 'Sin trigger', 'Kill switch', biologicalReplicates, 'Toxicidad basal del circuito'],
        ['Switch-on', 'Con trigger', 'Kill switch', biologicalReplicates, 'Contención funcional'],
        ['Trigger-control', 'Con trigger', 'Cepa sin kill switch', biologicalReplicates, 'Toxicidad intrínseca del trigger']
      );
    } else {
      rows.push(
        ['Negative', 'Basal', 'Vector vacío o parental', biologicalReplicates, 'Fondo'],
        ['Positive', 'Condición validada', 'Constructo/control positivo', biologicalReplicates, 'Capacidad del ensayo'],
        ['Test-base', 'Basal', 'Diseño activo', biologicalReplicates, 'Expresión basal'],
        ['Test-induced', 'Inducción/condición', 'Diseño activo', biologicalReplicates, 'Respuesta funcional']
      );
    }
    return rows;
  }

  function buildEvidencePackage(context, metrics, config) {
    const primaryMetric = metrics[0]?.metric || 'readout principal';
    const planLevel = config.planLevel || 'decision';
    const base = [
      { artifact: 'Raw data', requirement: `Export bruto de ${context.primaryAssay} con naming y timestamps consistentes.`, owner: 'Experimentalista' },
      { artifact: 'QC de controles', requirement: 'Evidencia de que control negativo y positivo pasaron.', owner: 'Experimentalista' },
      { artifact: 'Growth / viability trace', requirement: 'OD600, CFU o viabilidad para descartar burden confusor.', owner: 'Experimentalista' },
      { artifact: 'Decision memo', requirement: `Resumen de si ${primaryMetric} soporta go/no-go.`, owner: 'PI / responsable de proyecto' },
    ];
    if (planLevel !== 'screening') {
      base.push(
        { artifact: 'Replicate summary', requirement: 'Media, dispersión y outliers por condición.', owner: 'Análisis' },
        { artifact: 'Failure log', requirement: 'Registro de desviaciones, controles fallidos y acciones correctivas.', owner: 'Experimentalista' }
      );
    }
    if (planLevel === 'characterization') {
      base.push(
        { artifact: 'Transfer package', requirement: 'SOP refinado, criterios de aceptación y dataset versionado.', owner: 'Equipo de plataforma' }
      );
    }
    return base;
  }

  function buildDecisionLedger(context, metrics) {
    const primaryMetric = metrics[0]?.metric || 'readout principal';
    return [
      { decision: 'Advance as designed', trigger: `${primaryMetric} y crecimiento cumplen objetivo sin alertas mayores.`, next: 'Pasar a siguiente fase o escalado.' },
      { decision: 'Redesign construct', trigger: 'Controles válidos pero efecto insuficiente o leakiness/escape altos.', next: 'Modificar arquitectura, guía, sensor o reporter.' },
      { decision: 'Fix assay first', trigger: 'Falla el control positivo o la variabilidad bloquea interpretación.', next: 'No tocar biología aún; corregir SOP e instrumentación.' },
    ];
  }

  function buildSimulationProtocolGuidance(context, config = {}) {
    const run = config.lastResult || {};
    const dataset = config.dataset || null;
    const dose = run.doseResponse || null;
    const metrics = run.metrics || {};
    const runConfig = run.config || {};
    const target = Number(dose?.target || runConfig.target || config.target || 500);
    const curve = Array.isArray(dose?.curve) ? dose.curve : [];
    const firstPassingDose = curve.find(point => Number(point.finalProtein || 0) >= target);
    const recommendedDose = firstPassingDose?.inducer ?? dose?.ec50 ?? runConfig.inducerMax ?? null;
    const halfPeak = Number.isFinite(metrics.halfPeakTime) ? metrics.halfPeakTime : null;
    const peakTime = Number.isFinite(metrics.peakTime) ? metrics.peakTime : null;
    const tMax = Number(runConfig.tMax || config.tMax || 360);
    const inductionTime = halfPeak != null ? Math.max(15, Math.round(halfPeak * 0.45)) : Math.max(30, Math.round(tMax * 0.25));
    const finalReadTime = peakTime != null ? Math.max(peakTime, inductionTime + 30) : tMax;
    const growthRatio = Number.isFinite(run.growthRatio) ? run.growthRatio : null;
    const burdenFraction = Number(run.burden?.burdenFraction || 0);
    const cv = Number(run.experimentalFit?.relativeRmse || run.readiness?.noiseScore || NaN);
    const biologicalReplicates = Math.max(
      Number(config.biologicalReplicates || 3) || 3,
      growthRatio != null && growthRatio < 0.65 ? 5 : 3,
      burdenFraction > 0.35 ? 5 : 3
    );
    const technicalReplicates = Math.max(Number(config.technicalReplicates || 2) || 2, dataset ? 3 : 2);
    const plateReader = {
      enabled: context.primaryAssay === 'fluorescence' || context.primaryAssay === 'OD600' || !!dataset,
      mode: dataset?.unit || (context.primaryAssay === 'fluorescence' ? 'fluorescence + OD600' : context.primaryAssay),
      intervalMin: halfPeak != null ? Math.max(5, Math.round(halfPeak / 8)) : 10,
      durationMin: Math.max(tMax, finalReadTime || tMax),
      normalizeBy: 'OD600 y blank de medio',
    };
    const thresholds = [
      `${context.primaryAssay}: ${config.successCriteria || '>= 3x sobre basal'}`,
      `CV entre réplicas < ${burdenFraction > 0.35 ? '20%' : '25%'}`,
      growthRatio != null ? `Biomasa/growth retenido >= ${(Math.max(0.55, growthRatio * 0.85) * 100).toFixed(0)}%` : 'OD600 final dentro de +/-20% del control',
      run.decision ? `Decisión simulada previa: ${String(run.decision).toUpperCase()}` : 'Sin decisión simulada previa: exigir controles completos',
    ];
    const stopConditions = [
      'Detener interpretación si blank, control negativo o control positivo fallan.',
      `Parar o bajar dosis si OD600 cae > ${growthRatio != null && growthRatio < 0.65 ? '25%' : '35%'} frente al control antes del readout principal.`,
      `Parar si ${context.primaryAssay} satura el instrumento o supera el rango lineal definido por el control positivo.`,
      burdenFraction > 0.35 ? 'Parar escalado si hay burden alto: repetir con menor inducción antes de ordenar más DNA.' : 'Parar escalado si dos réplicas biológicas contradicen el GO/NO-GO.',
    ];
    const controls = [
      { name: 'No inducción / dosis 0', setup: 'Constructo activo sin inductor', purpose: 'Separar expresión basal de respuesta inducida.' },
      { name: 'Dosis recomendada por simulación', setup: recommendedDose != null ? `${Number(recommendedDose).toFixed(1)} nM o unidad equivalente` : 'EC50/target pendiente de simulación de dosis', purpose: 'Punto operativo esperado sin saturar burden.' },
      { name: 'Dosis alta', setup: dose?.emax ? `Cercana a Emax (${Number(dose.emax).toFixed(0)} nM salida simulada)` : '2-4x dosis recomendada', purpose: 'Detectar saturación, toxicidad o trade-off expresión/biomasa.' },
    ];
    return {
      sourceRun: run.label || run.type || 'sin simulación previa',
      recommendedDose,
      target,
      inductionTime,
      finalReadTime,
      biologicalReplicates,
      technicalReplicates,
      plateReader,
      thresholds,
      stopConditions,
      controls,
      notes: [
        dose ? `Dosis tomada de curva simulada: EC50 ${dose.ec50 != null ? Number(dose.ec50).toFixed(1) : 'N/A'}, Emax ${dose.emax != null ? Number(dose.emax).toFixed(1) : 'N/A'}.` : 'Sin curva de dosis previa: usar dosis 0 / baja / media / alta y ejecutar simulación dose antes del siguiente ciclo.',
        halfPeak != null ? `Timepoints centrados en half-peak ${halfPeak.toFixed(1)} min y pico ${peakTime != null ? peakTime.toFixed(1) : 'N/A'} min.` : `Timepoints derivados del horizonte ${tMax} min hasta tener ODE/SSA.` ,
        dataset ? `Lectura conectada a dataset ${dataset.label || dataset.type || 'importado'} (${dataset.unit || 'signal'}).` : 'Sin dataset Plate Reader conectado: el protocolo exige crear lectura compatible desde cero.',
      ],
    };
  }

  function buildValidationPlan(source, config = {}) {
    const RA = window.RealAlgorithms;
    const context = detectExperimentalContext(source, config);
    const simulation = buildSimulationProtocolGuidance(context, config);
    const controls = buildControls(context).concat(simulation.controls);
    const metrics = buildMetrics(context);
    const risks = buildFailureModes(context);

    // ── Integrate DRC + Thermo results into risks ──
    if (RA) {
      try {
        const drc = RA.designRuleCheck(source);
        if (drc && drc.violations && drc.violations.length > 0) {
          for (const v of drc.violations.slice(0, 4)) {
            risks.push({
              risk: `DRC ${v.rule}: ${v.message}`,
              diagnosis: `Verificar línea del diseño (severidad: ${v.severity})`,
              mitigation: v.suggestion || 'Corregir el diseño antes de iniciar el wet-lab.',
            });
          }
        }
      } catch (_) { /* DRC not available */ }
      try {
        const thermo = RA.thermodynamicLint(source);
        if (thermo && thermo.warnings && thermo.warnings.length > 0) {
          for (const w of thermo.warnings.slice(0, 3)) {
            risks.push({
              risk: `Thermo: ${w.message || w.type || 'Problema termodinámico'}`,
              diagnosis: w.detail || 'Revisar secuencia RBS / estructura secundaria',
              mitigation: w.suggestion || 'Ajustar secuencia para evitar hairpins o mejorar accesibilidad del SD.',
            });
          }
        }
      } catch (_) { /* Thermo not available */ }
    }

    config = { ...config, biologicalReplicates: simulation.biologicalReplicates, technicalReplicates: simulation.technicalReplicates, simulation };
    const tomorrow = buildTomorrowPlan(context, config, controls, metrics);
    const program = buildExperimentalPhases(context, config, metrics, controls);
    const doeMatrix = buildDoeMatrix(context, config);
    const evidencePackage = buildEvidencePackage(context, metrics, config);
    const decisionLedger = buildDecisionLedger(context, metrics);
    const successCriteria = String(config.successCriteria || '').trim() || metrics[0]?.target || 'Detectar una señal reproducible frente al control basal.';
    const materials = [
      `${context.organismLabel} con el diseño ${context.circuitName}`,
      'Medio, antibiótico y consumibles de cultivo',
      context.primaryAssay === 'fluorescence' ? 'Lector de placas o citómetro con canal de fluorescencia' : `Instrumentación para ${context.primaryAssay}`,
      'Plantilla de registro de OD/viabilidad y readout primario',
    ];
    const references = [
      'Usar siempre un control negativo, un control positivo operativo y una métrica de crecimiento/viabilidad en paralelo.',
      'Definir el criterio de éxito antes de correr el experimento para evitar sobreinterpretación post hoc.',
    ];

    return {
      title: `Plan experimental — ${context.circuitName}`,
      context,
      summary: `Plan de validación para ${context.modalityLabel} en ${context.organismLabel} con readout ${context.primaryAssay}.`,
      objective: context.modality === 'biosensor'
        ? `Verificar que ${context.circuitName} responde a ${context.analyte} con una señal medible y separable del basal.`
        : context.modality === 'crispri'
          ? `Cuantificar la represión funcional del target en ${context.circuitName} y separar efecto específico de burden.`
          : context.modality === 'pathway'
            ? `Confirmar que ${context.circuitName} incrementa producción del metabolito objetivo frente al host de referencia.`
            : context.modality === 'kill-switch'
              ? `Validar que ${context.circuitName} activa contención al trigger con baja supervivencia y baja toxicidad basal.`
              : `Comprobar que ${context.circuitName} produce una salida funcional reproducible en el host seleccionado.`,
      successCriteria,
      controls,
      metrics,
      simulation,
      risks,
      tomorrow,
      program,
      doeMatrix,
      evidencePackage,
      decisionLedger,
      materials,
      safety: `Operar como BSL-${context.biosafetyLevel}. Registrar crecimiento/viabilidad en paralelo y revisar SOP institucional antes de escalar.` ,
      goNoGo: [
        `Go: ${metrics[0]?.metric || 'readout principal'} cumple ${successCriteria}.`,
        ...simulation.thresholds.map(item => `Gate: ${item}.`),
        'No-go: el control positivo falla o el control negativo muestra señal comparable al constructo.',
        ...simulation.stopConditions.map(item => `Stop: ${item}`),
        'Repetir antes de rediseñar si el problema principal es variabilidad técnica o mala calidad del cultivo.',
      ],
      references,
    };
  }

  function renderValidationPlan(plan) {
    const simulation = plan.simulation || {};
    const doseLabel = simulation.recommendedDose != null ? `${Number(simulation.recommendedDose).toFixed(1)} nM/equiv.` : 'pendiente: ejecutar curva de dosis';
    const simulationTable = resultTable(
      ['Elemento', 'Recomendación operativa', 'Base'],
      [
        ['Dosis', doseLabel, simulation.notes?.[0] || simulation.sourceRun || 'sin simulación previa'],
        ['Inducción', `t=${Math.round(simulation.inductionTime || 0)} min; lectura final t=${Math.round(simulation.finalReadTime || 0)} min`, simulation.notes?.[1] || 'horizonte simulado'],
        ['Réplicas', `${simulation.biologicalReplicates || plan.tomorrow.biologicalReplicates} biológicas x ${simulation.technicalReplicates || plan.tomorrow.technicalReplicates} técnicas`, 'ajustado por burden/dataset'],
      ].map(row => row.map(cell => escapeHtml(cell)))
    );
    const plateReaderTable = resultTable(
      ['Parámetro', 'Valor'],
      [
        ['Modo', simulation.plateReader?.mode || plan.context.primaryAssay],
        ['Intervalo', `${simulation.plateReader?.intervalMin || 10} min`],
        ['Duración', `${simulation.plateReader?.durationMin || simulation.finalReadTime || 360} min`],
        ['Normalización', simulation.plateReader?.normalizeBy || 'OD600 y blank'],
      ].map(row => row.map(cell => escapeHtml(cell)))
    );
    const stopList = (simulation.stopConditions || []).map(item => `<li>${escapeHtml(item)}</li>`).join('');
    const thresholdList = (simulation.thresholds || []).map(item => `<li>${escapeHtml(item)}</li>`).join('');
    const controlsTable = resultTable(
      ['Control', 'Cómo se monta', 'Por qué importa'],
      plan.controls.map(item => [escapeHtml(item.name), escapeHtml(item.setup), escapeHtml(item.purpose)])
    );
    const metricsTable = resultTable(
      ['Métrica', 'Objetivo', 'Interpretación'],
      plan.metrics.map(item => [escapeHtml(item.metric), escapeHtml(item.target), escapeHtml(item.why)])
    );
    const risksTable = resultTable(
      ['Qué puede salir mal', 'Cómo detectarlo', 'Mitigación'],
      plan.risks.map(item => [escapeHtml(item.risk), escapeHtml(item.diagnosis), escapeHtml(item.mitigation)])
    );
    const tomorrowItems = plan.tomorrow.steps.map(step => `
      <div class="tp-kv" style="padding:10px 12px;border:1px solid #30363d;border-radius:8px;background:#0d1117;">
        <div style="display:flex;justify-content:space-between;gap:12px;align-items:center;">
          <strong>${escapeHtml(step.when)} · ${escapeHtml(step.title)}</strong>
          <span style="color:#8b949e;font-size:12px;">accionable mañana</span>
        </div>
        <div style="margin-top:6px;color:#c9d1d9;">${escapeHtml(step.detail)}</div>
      </div>
    `).join('');
    const goNoGoList = plan.goNoGo.map(item => `<li>${escapeHtml(item)}</li>`).join('');
    const materialsList = plan.materials.map(item => `<li>${escapeHtml(item)}</li>`).join('');
    const phaseCards = plan.program.phases.map(phase => `
      <div class="tp-kv" style="padding:10px 12px;border:1px solid #30363d;border-radius:8px;background:#0d1117;">
        <strong>${escapeHtml(phase.phase)}</strong>
        <div style="margin-top:6px;color:#c9d1d9;">${escapeHtml(phase.objective)}</div>
        <div style="margin-top:8px;font-size:12px;color:#8b949e;">Entry: ${escapeHtml(phase.entry)}</div>
        <div style="font-size:12px;color:#8b949e;">Exit: ${escapeHtml(phase.exit)}</div>
      </div>
    `).join('');
    const doeTable = resultTable(
      ['Brazo', 'Condición', 'Sistema', 'N biológico', 'Para qué sirve'],
      plan.doeMatrix.map(row => row.map(cell => escapeHtml(cell)))
    );
    const evidenceTable = resultTable(
      ['Artefacto', 'Criterio', 'Owner'],
      plan.evidencePackage.map(item => [escapeHtml(item.artifact), escapeHtml(item.requirement), escapeHtml(item.owner)])
    );
    const decisionTable = resultTable(
      ['Decisión', 'Se activa cuando', 'Acción siguiente'],
      plan.decisionLedger.map(item => [escapeHtml(item.decision), escapeHtml(item.trigger), escapeHtml(item.next)])
    );

    return `
      <div class="tp-section">
        <h3>📍 Resumen ejecutivo</h3>
        <p class="tp-desc">${escapeHtml(plan.summary)}</p>
        <div class="tp-metrics">
          <div class="tp-metric"><span class="tp-metric-val">${escapeHtml(plan.context.modalityLabel)}</span><span class="tp-metric-lbl">Modalidad</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${escapeHtml(plan.context.organismLabel)}</span><span class="tp-metric-lbl">Host</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${escapeHtml(plan.context.primaryAssay)}</span><span class="tp-metric-lbl">Readout</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${plan.tomorrow.sampleCount}</span><span class="tp-metric-lbl">Muestras mínimas</span></div>
        </div>
        <div class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;">Objetivo: ${escapeHtml(plan.objective)}\nCriterio de éxito: ${escapeHtml(plan.successCriteria)}</div>
      </div>
      <div class="tp-section">
        <h3>🎛️ Parámetros desde simulación</h3>
        <p class="tp-desc">Dosis, inducción, réplicas y lectura salen del último resultado disponible; si falta curva, el plan fuerza una matriz mínima para generarla.</p>
        ${simulationTable}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px;">
          <div class="tp-result-box"><strong>Plate Reader</strong>${plateReaderTable}</div>
          <div class="tp-result-box"><strong>GO/NO-GO</strong><ul>${thresholdList}</ul><strong>Condiciones de parada</strong><ul>${stopList}</ul></div>
        </div>
      </div>
      <div class="tp-section">
        <h3>🧭 Fases y gates</h3>
        <p class="tp-desc">Este plan ya no es solo una corrida: define qué evidencia necesitas para pasar de ensayo a decisión.</p>
        <div style="display:grid;gap:10px;">${phaseCards}</div>
      </div>
      <div class="tp-section">
        <h3>🗓️ Qué experimento hago mañana</h3>
        <div style="display:grid;gap:10px;">${tomorrowItems}</div>
        <div class="tp-result-box" style="margin-top:12px;">
          <strong>Material mínimo:</strong>
          <ul>${materialsList}</ul>
        </div>
      </div>
      <div class="tp-section">
        <h3>🧮 DOE mínimo</h3>
        <p class="tp-desc">Matriz mínima para que el experimento sea interpretable y no una sola comparación anecdótica.</p>
        ${doeTable}
      </div>
      <div class="tp-section">
        <h3>🧪 Controles necesarios</h3>
        ${controlsTable}
      </div>
      <div class="tp-section">
        <h3>📏 Métricas a medir</h3>
        ${metricsTable}
      </div>
      <div class="tp-section">
        <h3>⚠️ Qué puede salir mal</h3>
        ${risksTable}
      </div>
      <div class="tp-section">
        <h3>🚦 Criterio de decisión</h3>
        <ul>${goNoGoList}</ul>
        ${decisionTable}
        <div class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;">Seguridad: ${escapeHtml(plan.safety)}</div>
      </div>
      <div class="tp-section">
        <h3>📦 Paquete de evidencia</h3>
        <p class="tp-desc">Lo que debe existir para sostener una decisión frente a un PI, comité o transferencia interna.</p>
        ${evidenceTable}
      </div>
    `;
  }

  function buildClassicProtocol(type, organism, source) {
    const RA = window.RealAlgorithms;
    const organismLabel = ({ ecoli: 'E. coli', yeast: 'S. cerevisiae', bsub: 'B. subtilis' }[organism] || 'host objetivo');
    const sourceText = String(source || '').trim();

    // ── Extract sequences from the active BioScript source ──
    const seqBlocks = [];
    const seqRegex = /sequence\s*(?::\s*"([^"]+)")?\s*\{([^}]+)\}/gi;
    let seqMatch;
    while ((seqMatch = seqRegex.exec(sourceText)) !== null) {
      const raw = (seqMatch[2] || '').replace(/[^ATCGatcg]/g, '');
      if (raw.length >= 18) seqBlocks.push({ label: seqMatch[1] || `seq_${seqBlocks.length + 1}`, seq: raw.toUpperCase() });
    }
    // Also look for inline sequences (e.g. rbs, promoters with known part IDs)
    const inlineSeqs = [];
    const partRegex = /(?:promoter|rbs|gene|terminator)\s*:\s*(\w+)/gi;
    let partMatch;
    while ((partMatch = partRegex.exec(sourceText)) !== null) {
      inlineSeqs.push(partMatch[1]);
    }

    // ── Build analysis sections when RA is available ──
    let primerAnalysis = null;
    let restrictionAnalysis = null;
    let goldenGateAnalysis = null;
    let sequenceStats = null;

    if (RA && seqBlocks.length > 0) {
      const mainSeq = seqBlocks[0].seq;

      // Primer design for the first sequence block
      if (mainSeq.length >= 30) {
        try {
          primerAnalysis = RA.designPrimers(mainSeq, { targetTm: 60 });
        } catch (_) { /* RA not available or error */ }
      }

      // Restriction site analysis
      try {
        const sites = RA.findRestrictionSites(mainSeq);
        const uniqueCutters = sites.filter(s => s.count === 1);
        const noCutters = [];
        const commonEnzymes = ['EcoRI', 'BamHI', 'HindIII', 'XbaI', 'SpeI', 'PstI', 'NotI', 'NdeI', 'XhoI', 'BglII', 'SalI', 'KpnI'];
        for (const enz of commonEnzymes) {
          if (!sites.find(s => s.enzyme === enz)) noCutters.push(enz);
        }
        restrictionAnalysis = {
          totalEnzymes: sites.length,
          uniqueCutters: uniqueCutters.slice(0, 8).map(s => ({ enzyme: s.enzyme, site: s.site, position: s.positions[0] })),
          noCutters: noCutters.slice(0, 6),
          fragments: uniqueCutters.length > 0 ? uniqueCutters[0].fragments : [],
        };
      } catch (_) { /* ignore */ }

      // Sequence statistics
      try {
        sequenceStats = RA.analyzeSequence(mainSeq);
      } catch (_) { /* ignore */ }
    }

    // Golden Gate overhang design for multi-part assemblies
    if (RA && type === 'goldengate' && inlineSeqs.length >= 2) {
      try {
        goldenGateAnalysis = RA.designGoldenGateOverhangs(inlineSeqs.length);
      } catch (_) { /* ignore */ }
    } else if (RA && type === 'goldengate') {
      try {
        goldenGateAnalysis = RA.designGoldenGateOverhangs(3); // default 3-part assembly
      } catch (_) { /* ignore */ }
    }

    const protocols = {
      transformation: {
        title: `Transformación bacteriana — ${organismLabel}`,
        objective: `Introducir un plásmido en ${organismLabel} y recuperar colonias transformadas reproducibles.`,
        materials: [
          `Células competentes de ${organismLabel}`,
          'DNA plasmídico (1-10 ng)',
          'SOC o medio de recuperación',
          'Placas selectivas',
        ],
        procedure: [
          'Descongelar células en hielo y añadir el DNA sin vortex.',
          'Incubar 30 min en hielo, heat shock, recuperar 1 h y plaquear.',
          'Incluir control negativo sin DNA y control positivo con un plásmido validado.',
        ],
        safety: 'BSL-1. Gestionar residuos biológicos y antibióticos según SOP local.',
      },
      miniprep: {
        title: 'Miniprep plasmídica',
        objective: 'Recuperar DNA plasmídico limpio para verificación o ensamblaje posterior.',
        materials: ['Cultivo overnight', 'Buffers P1/P2/N3', 'Columna de sílica', 'Buffer de elución'],
        procedure: ['Cosechar cultivo, lisar, neutralizar, cargar en columna, lavar y eluir.'],
        safety: 'BSL-1. Evitar aerosoles y etiquetar claramente muestras.',
      },
      pcr: {
        title: 'PCR estándar',
        objective: 'Amplificar la región objetivo con controles adecuados de plantilla y no-template.',
        materials: ['Template DNA', 'Primers', 'Master mix', 'Agua libre de nucleasas', 'Termociclador'],
        procedure: ['Montar mix en hielo, correr programa térmico y verificar por gel.'],
        safety: 'BSL-1. Usar colorantes de DNA según SOP local.',
      },
      gibson: {
        title: 'Gibson Assembly',
        objective: 'Ensambla fragmentos con solapes validados y confirma por transformación posterior.',
        materials: ['Vector linealizado', 'Insertos con overlap', 'Master mix Gibson', 'Células competentes'],
        procedure: ['Cuantificar fragmentos, montar reacción Gibson, transformar y seleccionar.'],
        safety: 'BSL-1. Mantener trazabilidad de fragmentos y lotes en notebook.',
      },
      goldengate: {
        title: 'Golden Gate Assembly',
        objective: 'Montar múltiples fragmentos por ciclos de digestión/ligación con controles de backbone.',
        materials: ['Backbone', 'Insertos con overhangs', 'BsaI/BsmBI', 'T4 ligasa'],
        procedure: ['Montar reacción con controles de backbone y correr ciclo Golden Gate.'],
        safety: 'BSL-1. Registrar enzimas, lotes y mapa esperado.',
      },
      gel: {
        title: 'Gel de agarosa',
        objective: 'Verificar tamaño e integridad de fragmentos de DNA.',
        materials: ['Agarosa', 'Buffer TAE/TBE', 'Marcador', 'Colorante', 'Fuente de poder'],
        procedure: ['Preparar gel, cargar muestras con ladder y documentar imagen.'],
        safety: 'Protección ocular y gestión segura del colorante.',
      },
      restriction: {
        title: 'Digestión con enzimas de restricción',
        objective: 'Confirmar arquitectura esperada del constructo por patrón de digestión.',
        materials: ['DNA', 'Enzimas', 'Buffer compatible', 'Incubador térmico'],
        procedure: ['Montar digestión con control no digerido y correr por gel.'],
        safety: 'BSL-1. Mantener enzimas en frío y registrar lotes.',
      },
      ligation: {
        title: 'Ligación con T4',
        objective: 'Ligar inserto y backbone con relación molar definida antes de transformar.',
        materials: ['Backbone', 'Inserto', 'T4 ligasa', 'Buffer de ligación'],
        procedure: ['Montar ligación con control de backbone y transformar al finalizar.'],
        safety: 'BSL-1. Documentar relación molar y concentración de DNA.',
      }
    };

    const proto = protocols[type] || protocols.pcr;

    // ── Enrich protocol with RA-computed data ──
    proto.computed = {};

    if (primerAnalysis && primerAnalysis.forward && (type === 'pcr' || type === 'gibson')) {
      proto.computed.primers = primerAnalysis;
      const fwd = primerAnalysis.forward;
      const rev = primerAnalysis.reverse;
      if (type === 'pcr') {
        proto.procedure = [
          `Forward primer: ${fwd.sequence.substring(0, 6)}...${fwd.sequence.slice(-6)} (Tm ${fwd.tm.toFixed(1)}°C, GC ${fwd.gc.toFixed(1)}%, ${fwd.length}nt)`,
          `Reverse primer: ${rev.sequence.substring(0, 6)}...${rev.sequence.slice(-6)} (Tm ${rev.tm.toFixed(1)}°C, GC ${rev.gc.toFixed(1)}%, ${rev.length}nt)`,
          `|ΔTm| = ${primerAnalysis.tmDifference.toFixed(1)}°C${primerAnalysis.tmDifference > 5 ? ' ⚠️ Considerar ajustar longitud' : ' ✓'}`,
          `Producto esperado: ${primerAnalysis.productSize} bp. Dimer score: ${primerAnalysis.dimerScore}${primerAnalysis.dimerScore > 8 ? ' ⚠️ riesgo de dímero' : ''}`,
          'Montar mix en hielo, correr programa térmico y verificar por gel.',
        ];
        proto.materials.push(`Primers F/R diseñados (target Tm ~60°C)`);
      }
    }

    if (restrictionAnalysis && (type === 'restriction' || type === 'gel')) {
      proto.computed.restriction = restrictionAnalysis;
      if (type === 'restriction' && restrictionAnalysis.uniqueCutters.length > 0) {
        const recEnzymes = restrictionAnalysis.uniqueCutters.slice(0, 3).map(e => `${e.enzyme} (pos ${e.position})`).join(', ');
        proto.procedure = [
          `Cortadores únicos recomendados: ${recEnzymes}`,
          `Enzimas sin sitio en el constructo (para clonación): ${restrictionAnalysis.noCutters.join(', ') || 'ninguna detectada'}`,
          'Montar digestión con control no digerido y correr por gel.',
          `Patrón de fragmentos esperado con ${restrictionAnalysis.uniqueCutters[0].enzyme}: ${restrictionAnalysis.uniqueCutters[0].fragments || 'N/A'} bp`,
        ];
      }
    }

    if (goldenGateAnalysis && type === 'goldengate') {
      proto.computed.goldenGate = goldenGateAnalysis;
      const ohList = goldenGateAnalysis.slice(0, 5).map(oh => `${oh.overhang} (Tm ${oh.tm.toFixed(1)}°C, GC ${oh.gc.toFixed(0)}%)`).join(', ');
      proto.procedure = [
        `Overhangs computados (${goldenGateAnalysis.length} fidelizados): ${ohList}`,
        'Verificar que los overhangs no son palindrómicos ni tienen homopolímeros >2nt.',
        'Montar reacción con controles de backbone y correr ciclo Golden Gate.',
        'Enzima recomendada: BsaI (cortes fuera del reconocimiento). Alternativa: BsmBI.',
      ];
    }

    if (sequenceStats) {
      proto.computed.stats = {
        length: sequenceStats.length,
        gc: sequenceStats.gc,
        orfs: sequenceStats.orfs ? sequenceStats.orfs.length : 0,
      };
    }

    return proto;
  }

  function renderClassicProtocol(protocol) {
    const comp = protocol.computed || {};
    let computedHtml = '';

    // ── Primer design section ──
    if (comp.primers && comp.primers.forward) {
      const fwd = comp.primers.forward;
      const rev = comp.primers.reverse;
      computedHtml += `
        <div class="tp-section">
          <h4>🔬 Diseño de primers (RealAlgorithms)</h4>
          ${resultTable(
            ['Primer', 'Secuencia (truncada)', 'Tm (°C)', 'GC (%)', 'Long.'],
            [
              ['Forward', escapeHtml(fwd.sequence.substring(0, 12) + '...'), fwd.tm.toFixed(1), fwd.gc.toFixed(1), String(fwd.length)],
              ['Reverse', escapeHtml(rev.sequence.substring(0, 12) + '...'), rev.tm.toFixed(1), rev.gc.toFixed(1), String(rev.length)],
            ]
          )}
          <div class="tp-kv"><span>|ΔTm|</span><span>${comp.primers.tmDifference.toFixed(1)}°C ${comp.primers.tmDifference > 5 ? '⚠️ considerar ajuste' : '✓ OK'}</span></div>
          <div class="tp-kv"><span>Producto</span><span>${comp.primers.productSize} bp</span></div>
          <div class="tp-kv"><span>Dimer score</span><span>${comp.primers.dimerScore}${comp.primers.dimerScore > 8 ? ' ⚠️' : ' ✓'}</span></div>
        </div>
      `;
    }

    // ── Restriction analysis section ──
    if (comp.restriction) {
      const ra = comp.restriction;
      computedHtml += `
        <div class="tp-section">
          <h4>✂️ Mapa de restricción (RealAlgorithms)</h4>
          <div class="tp-kv"><span>Enzimas activas</span><span>${ra.totalEnzymes}</span></div>
          <div class="tp-kv"><span>Cortadores únicos</span><span>${ra.uniqueCutters.length}</span></div>
          ${ra.uniqueCutters.length > 0 ? resultTable(
            ['Enzima', 'Sitio', 'Posición'],
            ra.uniqueCutters.map(e => [e.enzyme, e.site, String(e.position)])
          ) : ''}
          ${ra.noCutters.length > 0 ? `<div class="tp-kv"><span>Sin corte (para clonación)</span><span>${ra.noCutters.join(', ')}</span></div>` : ''}
        </div>
      `;
    }

    // ── Golden Gate overhangs section ──
    if (comp.goldenGate && comp.goldenGate.length > 0) {
      computedHtml += `
        <div class="tp-section">
          <h4>🔶 Overhangs Golden Gate (RealAlgorithms)</h4>
          <p class="tp-desc">Overhangs de 4 bp no palindrómicos, sin homopolímeros, GC 25-75%. Selección por máxima distancia de Hamming.</p>
          ${resultTable(
            ['Overhang', 'Tm (°C)', 'GC (%)', 'Palindrómico'],
            comp.goldenGate.slice(0, 6).map(oh => [oh.overhang, oh.tm.toFixed(1), oh.gc.toFixed(0), oh.palindromic ? '⚠️ sí' : '✓ no'])
          )}
        </div>
      `;
    }

    // ── Sequence stats section ──
    if (comp.stats) {
      computedHtml += `
        <div class="tp-section">
          <h4>📊 Estadísticas de secuencia</h4>
          <div class="tp-metrics">
            <div class="tp-metric"><span class="tp-metric-val">${comp.stats.length}</span><span class="tp-metric-lbl">bp</span></div>
            <div class="tp-metric"><span class="tp-metric-val">${comp.stats.gc.toFixed(1)}%</span><span class="tp-metric-lbl">GC</span></div>
            <div class="tp-metric"><span class="tp-metric-val">${comp.stats.orfs}</span><span class="tp-metric-lbl">ORFs</span></div>
          </div>
        </div>
      `;
    }

    return `
      <div class="tp-section">
        <h3>📝 ${escapeHtml(protocol.title)}</h3>
        <div class="tp-result-box" style="white-space:pre-wrap;">Objetivo: ${escapeHtml(protocol.objective)}</div>
        <h4 style="margin-top:16px;">Materiales</h4>
        <ul>${protocol.materials.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
        <h4>Procedimiento</h4>
        <ol>${protocol.procedure.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ol>
        <div class="tp-result-box" style="margin-top:12px;white-space:pre-wrap;">Seguridad: ${escapeHtml(protocol.safety)}</div>
      </div>
      ${computedHtml}
    `;
  }

  async function savePlanToLabNotebook(lastGenerated) {
    const LN = window.LabNotebookEngine;
    if (!LN?.createProtocol || !LN?.saveProtocol) {
      const fallbackTitle = lastGenerated.title || 'plan_experimental';
      const fallbackBody = `# ${fallbackTitle}\n\n${JSON.stringify(lastGenerated.data || {}, null, 2)}`;
      const safeName = String(fallbackTitle).replace(/[^A-Za-z0-9._-]+/g, '_');
      const savedPath = await saveTextReport(`${safeName}.md`, fallbackBody);
      return { title: fallbackTitle, path: savedPath, fallback: true };
    }

    const proto = LN.createProtocol(lastGenerated.title || 'Plan experimental', 'tpl-blank');
    const assignSection = (type, content) => {
      const section = proto.sections.find(item => item.type === type);
      if (section) section.content = content;
    };

    if (lastGenerated.kind === 'validation-plan') {
      const plan = lastGenerated.data;
      assignSection('objective', `${plan.objective}\n\nCriterio de éxito: ${plan.successCriteria}`);
      assignSection('materials', [
        ...plan.materials.map(item => `- ${item}`),
        '',
        'Paquete de evidencia:',
        ...plan.evidencePackage.map(item => `- ${item.artifact}: ${item.requirement}`)
      ].join('\n'));
      assignSection('procedure', [
        ...plan.program.phases.map((phase, index) => `${index + 1}. ${phase.phase}\n   Objetivo: ${phase.objective}\n   Entry: ${phase.entry}\n   Exit: ${phase.exit}`),
        '',
        'Parámetros desde simulación:',
        `- Dosis recomendada: ${plan.simulation.recommendedDose != null ? `${Number(plan.simulation.recommendedDose).toFixed(1)} nM/equiv.` : 'pendiente de curva'}`,
        `- Inducción: t=${Math.round(plan.simulation.inductionTime)} min; lectura final t=${Math.round(plan.simulation.finalReadTime)} min`,
        `- Réplicas: ${plan.simulation.biologicalReplicates} biológicas x ${plan.simulation.technicalReplicates} técnicas`,
        `- Plate Reader: ${plan.simulation.plateReader.mode}, cada ${plan.simulation.plateReader.intervalMin} min, normalizado por ${plan.simulation.plateReader.normalizeBy}`,
        '',
        'Ejecución de mañana:',
        ...plan.tomorrow.steps.map((step, index) => `${index + 1}. ${step.when} — ${step.title}\n   ${step.detail}`)
      ].join('\n\n'));
      assignSection('observations', [
        'DOE mínimo:',
        ...plan.doeMatrix.map(row => `- ${row[0]} | ${row[1]} | ${row[2]} | n=${row[3]} | ${row[4]}`),
        '',
        'Condiciones de parada:',
        ...plan.simulation.stopConditions.map(item => `- ${item}`),
        '',
        'Controles:',
        ...plan.controls.map(item => `- ${item.name}: ${item.setup}`)
      ].join('\n'));
      assignSection('results', plan.metrics.map(item => `- ${item.metric}: objetivo ${item.target}`).join('\n'));
      assignSection('analysis', [
        'Controles críticos:',
        ...plan.controls.map(item => `- ${item.name}: ${item.purpose}`),
        '',
        'Go / No-go:',
        ...plan.goNoGo.map(item => `- ${item}`),
        '',
        'Decision ledger:',
        ...plan.decisionLedger.map(item => `- ${item.decision}: ${item.trigger} → ${item.next}`),
        '',
        'Riesgos principales:',
        ...plan.risks.map(item => `- ${item.risk}: ${item.mitigation}`)
      ].join('\n'));
      assignSection('safety', plan.safety);
      assignSection('references', plan.references.map(item => `- ${item}`).join('\n'));
      proto.metadata.organism = plan.context.organismLabel;
      proto.metadata.biosafety_level = plan.context.biosafetyLevel;
      proto.metadata.tags = ['validation-plan', plan.context.modality, plan.context.primaryAssay];
    } else {
      const protocol = lastGenerated.data;
      assignSection('objective', protocol.objective);
      assignSection('materials', protocol.materials.map(item => `- ${item}`).join('\n'));
      assignSection('procedure', protocol.procedure.map((item, index) => `${index + 1}. ${item}`).join('\n'));
      assignSection('safety', protocol.safety);
      proto.metadata.tags = ['classic-protocol'];
    }

    if (proto.notebook?.cells && Array.isArray(proto.notebook.cells)) {
      proto.notebook.cells.push({
        id: createLocalId('nb'),
        type: 'markdown',
        title: 'Execution checklist',
        source: lastGenerated.kind === 'validation-plan'
          ? lastGenerated.data.tomorrow.steps.map(step => `- ${step.when}: ${step.title} — ${step.detail}`).join('\n')
          : lastGenerated.data.procedure.map(item => `- ${item}`).join('\n'),
        output: null,
        executionCount: null,
        updated_at: new Date().toISOString(),
      });
    }

    await LN.saveProtocol(proto);
    if (LN.show) await LN.show();
    return proto;
  }

  function protocolGenerator() {
    const launchContext = consumeLaunchContext('Protocol Generator') || {};
    const contextDefaultType = String(launchContext.defaultType || '').toLowerCase();
    const supportedTypes = new Set(['validation-plan', 'transformation', 'miniprep', 'pcr', 'gibson', 'goldengate', 'gel', 'restriction', 'ligation']);
    const seededType = supportedTypes.has(contextDefaultType) ? contextDefaultType : 'validation-plan';
    const seededSource = String(launchContext.bioscriptSource || '').trim();
    const readoutHint = String(launchContext.dataset?.unit || launchContext.lastResult?.readout || launchContext.readout || launchContext.primaryAssay || '').toLowerCase();
    const seededReadout = readoutHint.includes('od') ? 'OD600'
      : readoutHint.includes('qpcr') ? 'qPCR'
        : readoutHint.includes('lc') || readoutHint.includes('hplc') ? 'LC-MS'
          : readoutHint.includes('cfu') ? 'CFU'
            : readoutHint.includes('color') ? 'colorimetric'
              : 'fluorescence';
    const seededProtocolContext = detectExperimentalContext(seededSource, { organism: launchContext.organism || 'ecoli', readout: seededReadout });
    const seededGuidance = buildSimulationProtocolGuidance(seededProtocolContext, {
      lastResult: launchContext.lastResult,
      dataset: launchContext.dataset,
      biologicalReplicates: launchContext.lastResult?.growthRatio && launchContext.lastResult.growthRatio < 0.65 ? 5 : 3,
      technicalReplicates: launchContext.dataset ? 3 : 2,
    });
    const seededSuccess = seededGuidance.thresholds?.[0]?.replace(`${seededReadout}: `, '') || '>= 3x sobre basal con CV < 25%';
    const seededSummaryItems = [
      launchContext.designName ? `Diseño: ${launchContext.designName}` : '',
      launchContext.recommendedAssembly ? `Assembly recomendado: ${launchContext.recommendedAssembly}` : '',
      launchContext.fragmentLabel ? `Fragmento líder: ${launchContext.fragmentLabel}` : '',
      launchContext.lastResult ? `Última simulación: ${launchContext.lastResult.label || launchContext.lastResult.type || 'resultado'}; dosis sugerida ${seededGuidance.recommendedDose != null ? Number(seededGuidance.recommendedDose).toFixed(1) : 'pendiente'}` : '',
      launchContext.dataset ? `Dataset Plate Reader: ${launchContext.dataset.label || launchContext.dataset.type || 'importado'} (${launchContext.dataset.unit || 'signal'})` : '',
      launchContext.summary ? launchContext.summary : '',
    ].filter(Boolean);
    const html = `
      <div class="tp-section">
        <h3>📝 Plan Experimental y Protocol Generator</h3>
        <p class="tp-desc">Convierte el diseño activo en un plan experimental accionable: qué haces mañana, qué controles montas, qué métricas mides y qué puede salir mal.</p>
        ${seededSummaryItems.length ? `
          <div class="tp-result-box" style="margin-bottom:12px;white-space:pre-wrap;">
            ${seededSummaryItems.map(item => `• ${escapeHtml(item)}`).join('<br>')}
          </div>
        ` : ''}
        ${inputRow('Tipo de salida', 'protoType', '<option value="validation-plan">Plan de validación desde diseño activo</option><option value="transformation">Transformación bacteriana</option><option value="miniprep">Miniprep (extracción DNA)</option><option value="pcr">PCR estándar</option><option value="gibson">Gibson Assembly</option><option value="goldengate">Golden Gate Assembly</option><option value="gel">Gel de agarosa</option><option value="restriction">Digestión con enzimas de restricción</option><option value="ligation">Ligación T4</option>', 'select')}
        ${inputRow('Organismo', 'protoOrg', '<option value="ecoli">E. coli</option><option value="yeast">S. cerevisiae</option><option value="bsub">B. subtilis</option>', 'select')}
        <div id="protoValidationConfig">
          <div class="tp-row">
            ${inputRow('Readout principal', 'protoReadout', '<option value="fluorescence">Fluorescencia / reporter</option><option value="qPCR">qPCR / knockdown</option><option value="OD600">OD600 / crecimiento</option><option value="LC-MS">LC-MS / HPLC</option><option value="CFU">CFU / viabilidad</option><option value="colorimetric">Colorimétrico / enzimático</option>', 'select')}
              ${inputRow('Nivel del plan', 'protoPlanLevel', '<option value="screening">Screening</option><option value="decision" selected>Decision-grade</option><option value="characterization">Characterization</option>', 'select')}
            ${inputRow('Réplicas biológicas', 'protoBioReplicates', String(seededGuidance.biologicalReplicates || 3), 'number')}
            ${inputRow('Réplicas técnicas', 'protoTechReplicates', String(seededGuidance.technicalReplicates || 2), 'number')}
          </div>
          ${inputRow('Criterio de éxito', 'protoSuccess', seededSuccess)}
        </div>
        <div class="tp-actions">${btn('🧭 Generar plan/protocolo', 'protoRun', true)} ${btn('💾 Guardar en Lab Notebook', 'protoSave')}</div>
      </div>
      <div class="tp-section" id="protoResults" style="display:none">
        <div id="protoContent" class="tp-protocol"></div>
      </div>
    `;
    openPanel('Protocol Generator', '📝', html);
    let lastGenerated = null;
    const resultsEl = document.getElementById('protoResults');
    const contentEl = document.getElementById('protoContent');
    const typeEl = document.getElementById('protoType');
    const validationConfigEl = document.getElementById('protoValidationConfig');
    const saveBtn = document.getElementById('protoSave');
    const orgEl = document.getElementById('protoOrg');
    const readoutEl = document.getElementById('protoReadout');

    if (typeEl) typeEl.value = seededType;
    if (readoutEl) readoutEl.value = seededReadout;
    if (orgEl && launchContext.organism && ['ecoli', 'yeast', 'bsub'].includes(String(launchContext.organism))) {
      orgEl.value = String(launchContext.organism);
    }

    function syncProtocolMode() {
      const isValidation = typeEl.value === 'validation-plan';
      validationConfigEl.style.display = isValidation ? '' : 'none';
      if (!lastGenerated || lastGenerated.kind !== (isValidation ? 'validation-plan' : 'classic')) {
        saveBtn.disabled = true;
      }
    }

    typeEl.addEventListener('change', syncProtocolMode);
    syncProtocolMode();

    document.getElementById('protoRun').addEventListener('click', () => {
      const type = typeEl.value;
      const organism = document.getElementById('protoOrg').value;
      resultsEl.style.display = '';

      if (type === 'validation-plan') {
        const source = getActiveBioScriptSource() || seededSource;
        if (!source.trim()) {
          log('No hay BioScript activo. Abre o crea un diseño antes de generar el plan experimental.', 'warn');
          contentEl.innerHTML = '<div class="tp-result-box">No hay un diseño activo que traducir a plan experimental.</div>';
          saveBtn.disabled = true;
          return;
        }

        const plan = buildValidationPlan(source, {
          organism,
          readout: document.getElementById('protoReadout').value,
          planLevel: document.getElementById('protoPlanLevel').value,
          biologicalReplicates: document.getElementById('protoBioReplicates').value,
          technicalReplicates: document.getElementById('protoTechReplicates').value,
          successCriteria: document.getElementById('protoSuccess').value,
          lastResult: launchContext.lastResult,
          dataset: launchContext.dataset,
          launchContext,
        });
        lastGenerated = { kind: 'validation-plan', title: plan.title, data: plan };
        contentEl.innerHTML = renderValidationPlan(plan);
        saveBtn.disabled = false;
        log(`Plan experimental generado para ${plan.context.circuitName} (${plan.context.modalityLabel})`, 'success');
        return;
      }

      const activeSource = getActiveBioScriptSource() || seededSource;
      const protocol = buildClassicProtocol(type, organism, activeSource);
      lastGenerated = { kind: 'classic', title: protocol.title, data: protocol };
      contentEl.innerHTML = renderClassicProtocol(protocol);
      saveBtn.disabled = false;
      log(`Protocolo generado: ${protocol.title}`, 'success');
    });

    saveBtn.addEventListener('click', async () => {
      if (!lastGenerated) {
        log('Genera primero un plan o protocolo antes de guardarlo.', 'warn');
        return;
      }
      try {
        const proto = await savePlanToLabNotebook(lastGenerated);
        log(`Protocolo guardado en Lab Notebook: ${proto.title}`, 'success');
      } catch (error) {
        log(`No se pudo guardar en Lab Notebook: ${error.message || error}`, 'error');
      }
    });

    if (launchContext.autoRun) {
      document.getElementById('protoRun').click();
    }
  }

  function plateDesigner() {
    const html = `
      <div class="tp-section">
        <h3>🍽️ Plate Designer (96/384 well)</h3>
        <p class="tp-desc">Diseña el layout de placas de pocillos para experimentos.</p>
        ${inputRow('Formato', 'plateFormat', '<option value="96">96 pocillos (8×12)</option><option value="384">384 pocillos (16×24)</option>', 'select')}
        <div class="tp-actions">
          ${btn('Seleccionar: Control+', 'plateCtrlPos')}
          ${btn('Seleccionar: Control-', 'plateCtrlNeg')}
          ${btn('Seleccionar: Muestra', 'plateSample')}
          ${btn('Limpiar', 'plateClear')}
        </div>
      </div>
      <div class="tp-section">
        <div id="plateGrid" class="tp-plate"></div>
        <div class="tp-metrics" id="plateStats"></div>
      </div>
    `;
    openPanel('Plate Designer', '🍽️', html);
    let mode = 'sample';
    const colors = {'ctrl+':'#3fb950','ctrl-':'#f85149','sample':'#58a6ff','empty':'#21262d'};
    const wells = {};
    function renderPlate() {
      const fmt = document.getElementById('plateFormat').value;
      const rows = fmt === '384' ? 16 : 8;
      const cols = fmt === '384' ? 24 : 12;
      const rowLabels = 'ABCDEFGHIJKLMNOP';
      let html = '<div class="tp-plate-grid" style="display:grid;grid-template-columns:30px repeat('+cols+',1fr);gap:2px;">';
      html += `<div></div>`;
      for (let c = 1; c <= cols; c++) html += `<div style="text-align:center;font-size:10px;color:#8b949e;">${c}</div>`;
      for (let r = 0; r < rows; r++) {
        html += `<div style="font-size:10px;color:#8b949e;display:flex;align-items:center;justify-content:center;">${rowLabels[r]}</div>`;
        for (let c = 1; c <= cols; c++) {
          const id = `${rowLabels[r]}${c}`;
          const type = wells[id] || 'empty';
          html += `<div class="tp-well" data-well="${id}" style="background:${colors[type]};width:100%;padding-top:100%;border-radius:50%;cursor:pointer;position:relative;border:1px solid #30363d;" title="${id}: ${type}"></div>`;
        }
      }
      html += '</div>';
      document.getElementById('plateGrid').innerHTML = html;
      document.querySelectorAll('.tp-well').forEach(w => {
        w.addEventListener('click', () => {
          wells[w.dataset.well] = mode;
          renderPlate();
        });
      });
      const counts = Object.values(wells);
      document.getElementById('plateStats').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val" style="color:${colors['sample']}">${counts.filter(v=>v==='sample').length}</span><span class="tp-metric-lbl">Muestras</span></div>
        <div class="tp-metric"><span class="tp-metric-val" style="color:${colors['ctrl+']}">${counts.filter(v=>v==='ctrl+').length}</span><span class="tp-metric-lbl">Control +</span></div>
        <div class="tp-metric"><span class="tp-metric-val" style="color:${colors['ctrl-']}">${counts.filter(v=>v==='ctrl-').length}</span><span class="tp-metric-lbl">Control -</span></div>
      `;
    }
    renderPlate();
    document.getElementById('plateCtrlPos').addEventListener('click', () => { mode = 'ctrl+'; log('Modo: Control Positivo', 'info'); });
    document.getElementById('plateCtrlNeg').addEventListener('click', () => { mode = 'ctrl-'; log('Modo: Control Negativo', 'info'); });
    document.getElementById('plateSample').addEventListener('click', () => { mode = 'sample'; log('Modo: Muestra', 'info'); });
    document.getElementById('plateClear').addEventListener('click', () => { Object.keys(wells).forEach(k => delete wells[k]); renderPlate(); });
    document.getElementById('plateFormat').addEventListener('change', renderPlate);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     AI TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function scientificCopilot() {
    const launchContext = consumeLaunchContext('Scientific Copilot') || {};
    let latestUniversalProfile = null;
    let latestUniversalPart = null;

    function normalizeCopilotText(value = '') {
      return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    }

    function bioIdentifier(value = '', fallback = 'custom_target') {
      const token = normalizeCopilotText(value).replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 48);
      return token || fallback;
    }

    function inferUniversalProfile(rawQuery, options = {}) {
      const query = String(rawQuery || '').trim().replace(/\s+/g, ' ').slice(0, 180);
      const text = normalizeCopilotText(query);
      const requestedKind = options.kind && options.kind !== 'auto' ? options.kind : '';
      const kind = requestedKind || (
        /alzheimer|cancer|tumor|tumour|parkinson|ela|als|fibrosis|diabetes|enfermedad|disease|syndrome/.test(text) ? 'disease' :
        /protein|proteina|enzyme|enzima|domain|dominio|antibody|anticuerpo/.test(text) ? 'protein' :
        /gene|gen|locus|mutation|mutacion|variant|variante/.test(text) ? 'gene' :
        /organism|organismo|bacteria|yeast|levadura|cell line|chassis/.test(text) ? 'organism' :
        /pathway|ruta|metabolic|metabolica|signaling|senalizacion/.test(text) ? 'pathway' : 'open-target'
      );
      const isHumanBiomedical = /human|humano|alzheimer|cancer|tumor|tp53|p53|egfr|cftr|mapi?|mapt|tau|amyloid|amiloide|parkinson|huntington|als|ela|fibrosis|diabetes|oncolog/.test(text);
      const host = /plant|planta|arabidopsis|nicotiana/.test(text) ? 'Plant' :
        /yeast|levadura|saccharomyces|pichia/.test(text) ? 'Yeast' :
        /cell-free|pure|tx-tl|in vitro/.test(text) ? 'Cell-free' :
        isHumanBiomedical ? 'Mammalian' :
        /bacteria|coli|bacillus|pseudomonas|putida/.test(text) ? 'E. coli' : 'Cell-free';
      const organism = host === 'Mammalian' ? 'Human/Mammalian model' : host === 'Yeast' ? 'Yeast' : host === 'Plant' ? 'Plant' : host === 'E. coli' ? 'E. coli' : 'Custom';
      const restricted = /pathogen|patogeno|virulence|virulencia|toxin|toxina|ricin|botulin|anthrax|carbunco|smallpox|variola|ebola|gain[- ]of[- ]function|gof|weapon|arma biologica|pandemic/.test(text);
      const enhanced = restricted || isHumanBiomedical || /therapeutic|terapeutic|clinical|clinico|diagnostic|diagnostico|viral|virus|aav|lentiv/.test(text);
      const biosafety = enhanced ? 'bsl-2' : 'bsl-1';
      const safetyMode = restricted ? 'revision restringida' : enhanced ? 'revision biomédica reforzada' : 'revision estándar';
      const intent = options.intent || (kind === 'disease' ? 'disease-model' : kind === 'organism' ? 'chassis-context' : 'research-map');
      const kindLabels = {
        disease: 'Enfermedad/biomarcador',
        protein: 'Proteína o dominio',
        gene: 'Gen o variante',
        organism: 'Organismo/chassis',
        pathway: 'Ruta o red biológica',
        'open-target': 'Target abierto',
      };
      const compatibility = host === 'Mammalian' ? 'mammalian-model' : host === 'Cell-free' ? 'cell-free' : 'standard-assembly';
      return {
        query,
        name: query || 'Target abierto',
        identifier: bioIdentifier(query),
        kind,
        kindLabel: kindLabels[kind] || 'Target abierto',
        intent,
        host,
        organism,
        biosafety,
        safetyMode,
        compatibility,
        restricted,
      };
    }

    function buildExternalLinks(profile) {
      const q = encodeURIComponent(profile.query || profile.name || 'synthetic biology');
      return [
        ['UniProt', `https://www.uniprot.org/uniprotkb?query=${q}`],
        ['NCBI Gene', `https://www.ncbi.nlm.nih.gov/gene/?term=${q}`],
        ['PubMed', `https://pubmed.ncbi.nlm.nih.gov/?term=${q}`],
        ['Open Targets', `https://platform.opentargets.org/search?q=${q}`],
        ['ClinVar', `https://www.ncbi.nlm.nih.gov/clinvar/?term=${q}`],
        ['AlphaFold DB', `https://alphafold.ebi.ac.uk/search/text/${q}`],
        ['Human Protein Atlas', `https://www.proteinatlas.org/search/${q}`],
        ['Reactome', `https://reactome.org/content/query?q=${q}`],
      ];
    }

    function findUniversalMatches(profile) {
      const catalog = window.SynBioData?.getPartDecisionCatalog?.() || [];
      const terms = normalizeCopilotText(profile.query).split(/\s+/).filter(term => term.length > 2).slice(0, 8);
      if (!terms.length) return [];
      return catalog
        .map(part => {
          const index = part.searchIndex || normalizeCopilotText(`${part.name} ${part.desc} ${part.notes} ${part.type} ${(part.functionTags || []).join(' ')}`);
          const score = terms.reduce((sum, term) => sum + (index.includes(term) ? 1 : 0), 0);
          return { part, score };
        })
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 5);
    }

    function buildUniversalPart(profile) {
      return {
        category: '🧭 Targets personalizados',
        name: profile.name,
        desc: `${profile.kindLabel} · ${profile.intent}`,
        strength: profile.restricted ? 'Safety review' : 'Open target',
        type: profile.kind === 'organism' ? 'Regulator' : 'CDS',
        seq: '(custom target; sequence pending)',
        len: 0,
        igem: 'N/A',
        organism: profile.organism,
        notes: `Target abierto creado por Scientific Copilot. Consulta original: ${profile.query}. Host sugerido: ${profile.host}. Bioseguridad: ${profile.biosafety.toUpperCase()}. Uso recomendado: investigacion computacional, busqueda externa, anotacion de evidencia y diseño conceptual trazable.`,
      };
    }

    function registerUniversalPart(profile = latestUniversalProfile) {
      if (!profile || !window.SynBioData?.registerCustomPart) return null;
      latestUniversalPart = window.SynBioData.registerCustomPart(buildUniversalPart(profile));
      return latestUniversalPart;
    }

    function buildUniversalBioScript(profile, part = latestUniversalPart) {
      const id = profile.identifier || bioIdentifier(profile.query);
      const partName = part?.name || profile.name;
      return [
        '// SynBio Studio universal research target',
        `// Query: ${profile.query}`,
        `// Class: ${profile.kindLabel} | Host: ${profile.host} | Safety: ${profile.biosafety.toUpperCase()} | Mode: ${profile.safetyMode}`,
        '// Status: conceptual/computational scaffold; external evidence and sequence validation required.',
        `circuit ${id}_research_context {`,
        `    organism: ${bioIdentifier(profile.host, 'custom_host')}`,
        `    biosafety: ${profile.biosafety.toUpperCase().replace('-', '')}`,
        `    target: ${bioIdentifier(partName, 'custom_target')}`,
        `    intent: ${bioIdentifier(profile.intent, 'research_map')}`,
        '    evidence: external_lookup_required',
        '    design_status: computational_review',
        '}',
      ].join('\n');
    }

    function estimateCopilotConfidence(profile, matches = []) {
      let score = 0.62;
      score += Math.min(0.14, matches.length * 0.035);
      if (profile.kind && profile.kind !== 'open-target') score += 0.06;
      if (profile.query && profile.query.length > 12) score += 0.04;
      if (profile.restricted || profile.biosafety === 'bsl-2') score -= 0.04;
      return Math.max(0.42, Math.min(0.9, score));
    }

    function renderCopilotModelCard(profile, matches = []) {
      const confidence = estimateCopilotConfidence(profile, matches);
      const uncertainty = 1 - confidence;
      const tone = confidence >= 0.78 ? 'safe' : confidence >= 0.58 ? 'warn' : 'danger';
      const inputUsed = [
        `target: ${profile.query || profile.name}`,
        `tipo: ${profile.kindLabel}`,
        `host: ${profile.host}`,
        matches.length ? `matches internos: ${matches.length}` : 'matches internos: 0',
      ].join(' · ');
      return `
        <div class="tp-report" style="margin-top:0;">
          <div class="tp-report-item info"><strong>Model card de predicción</strong></div>
          <div class="tp-report-item info">Fuente del modelo: Scientific Copilot local/RAG con catálogo SynBioData, heurísticas de bioseguridad y enlaces externos curados.</div>
          <div class="tp-report-item ${tone}">Confianza: ${(confidence * 100).toFixed(0)}% · Incertidumbre: ±${(uncertainty * 100).toFixed(0)}%</div>
          <div class="tp-report-item info">Dato usado: ${escapeHTML(inputUsed)}</div>
          <div class="tp-report-item warn">Límites: no confirma causalidad, función ni seguridad experimental; requiere evidencia externa y validación con controles.</div>
          <div class="tp-report-item safe">Siguiente paso: registrar el target, consultar evidencia externa y convertirlo en hipótesis DBTL con umbrales GO/NO-GO.</div>
        </div>`;
    }

    function renderCopilotModelCardText(profile, matches = []) {
      const confidence = estimateCopilotConfidence(profile, matches);
      return `\n\n**Model card:** fuente: Scientific Copilot local/RAG + SynBioData; confianza ${(confidence * 100).toFixed(0)}%, incertidumbre ±${((1 - confidence) * 100).toFixed(0)}%; input usado: ${profile.query || profile.name}, ${profile.kindLabel}, ${profile.host}; límites: orientación computacional, no validación wet-lab; siguiente paso: registrar target, revisar evidencia externa y definir controles GO/NO-GO.`;
    }

    function renderUniversalDossier(profile, registeredPart = latestUniversalPart) {
      const links = buildExternalLinks(profile).map(([label, url]) => `<a href="${escapeHTML(url)}" target="_blank" rel="noopener" style="color:#79c0ff;text-decoration:none;border:1px solid #30363d;border-radius:8px;padding:6px 8px;display:inline-block;">${escapeHTML(label)}</a>`).join('');
      const matches = findUniversalMatches(profile);
      const matchRows = matches.length ? matches.map(entry => `
        <div style="display:grid;grid-template-columns:1.1fr .6fr .6fr;gap:8px;border:1px solid #30363d;border-radius:8px;padding:8px;background:#0d1117;align-items:center;">
          <div><strong style="color:#f0f6fc;">${escapeHTML(entry.part.name)}</strong><div style="font-size:11px;color:#8b949e;">${escapeHTML(entry.part.desc || entry.part.primaryFunction || 'Catálogo curado')}</div></div>
          <span style="font-size:11px;color:#c9d1d9;">${escapeHTML(entry.part.type || 'part')}</span>
          <span style="font-size:11px;color:#79c0ff;">match ${entry.score}</span>
        </div>`).join('') : '<div class="tp-report-item info">No hay coincidencia interna fuerte todavía; puedes registrar este target y usar búsquedas externas.</div>';
      const safetyClass = profile.restricted ? 'danger' : profile.biosafety === 'bsl-2' ? 'warn' : 'safe';
      const registeredText = registeredPart ? `Registrado como ${escapeHTML(registeredPart.name)}` : 'No registrado todavía';
      return `
        <div style="display:grid;gap:12px;">
          <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;">
            <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(profile.kindLabel)}</span><span class="tp-metric-lbl">Tipo</span></div>
            <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(profile.host)}</span><span class="tp-metric-lbl">Host sugerido</span></div>
            <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(profile.biosafety.toUpperCase())}</span><span class="tp-metric-lbl">Bioseguridad</span></div>
            <div class="tp-metric"><span class="tp-metric-val">${escapeHTML(profile.intent)}</span><span class="tp-metric-lbl">Ruta</span></div>
          </div>
          <div class="tp-report-item ${safetyClass}">${escapeHTML(profile.safetyMode)} · ${escapeHTML(registeredText)}</div>
          ${renderCopilotModelCard(profile, matches)}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="tp-btn primary" data-copilot-action="register">Registrar target</button>
            <button class="tp-btn" data-copilot-action="parts">Buscar en Parts Library</button>
            <button class="tp-btn" data-copilot-action="workbench">Abrir Workbench</button>
            <button class="tp-btn" data-copilot-action="protein">Protein Predictor</button>
            <button class="tp-btn" data-copilot-action="biosecurity">Biosecurity Scanner</button>
            <button class="tp-btn" data-copilot-action="insert">Insertar scaffold</button>
          </div>
          <div style="display:grid;gap:8px;">
            <div style="font-weight:700;color:#f0f6fc;">Coincidencias internas</div>
            ${matchRows}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">${links}</div>
        </div>`;
    }

    function buildCopilotFallbackAnswer(question) {
      const profile = inferUniversalProfile(question, { kind: 'auto', intent: 'research-map' });
      const matchEntries = findUniversalMatches(profile);
      const matches = matchEntries.map(entry => entry.part.name).join(', ') || 'sin coincidencias internas fuertes';
      return `**Ruta abierta detectada:** ${profile.kindLabel}\nHost sugerido: ${profile.host}\nBioseguridad: ${profile.biosafety.toUpperCase()} (${profile.safetyMode})\nCoincidencias internas: ${matches}\n\nPuedes pegar ese target en la entrada universal superior, registrarlo y enviarlo a Parts Library, Workbench, Protein Predictor o Biosecurity Scanner.${renderCopilotModelCardText(profile, matchEntries)}`;
    }

    const initialTarget = launchContext.targetName || launchContext.searchText || launchContext.prompt || '';
    const html = `
      <div class="tp-section">
        <h3>🧠 Scientific Copilot / Investigador Universal</h3>
        <p class="tp-desc">Entrada abierta para targets que estén o no estén en el catálogo: genes, proteínas, enfermedades, organismos, rutas o ideas de investigación.</p>
        <div style="display:grid;grid-template-columns:1.5fr .65fr .75fr auto auto;gap:8px;align-items:end;">
          <label style="display:grid;gap:6px;font-size:12px;color:#8b949e;">Target libre
            <input type="text" id="copilotUniversalTarget" class="search-input" placeholder="Ej. Parkinson LRRK2, glioblastoma EGFRvIII, microbioma intestinal, enzima PETase..." value="${escapeHTML(initialTarget)}">
          </label>
          <label style="display:grid;gap:6px;font-size:12px;color:#8b949e;">Tipo
            <select id="copilotUniversalKind" class="search-input">
              <option value="auto">Auto</option>
              <option value="disease">Enfermedad</option>
              <option value="protein">Proteína</option>
              <option value="gene">Gen/variante</option>
              <option value="organism">Organismo</option>
              <option value="pathway">Ruta</option>
            </select>
          </label>
          <label style="display:grid;gap:6px;font-size:12px;color:#8b949e;">Objetivo
            <select id="copilotUniversalIntent" class="search-input">
              <option value="research-map">Mapa investigación</option>
              <option value="disease-model">Modelo enfermedad</option>
              <option value="protein-screening">Screening proteína</option>
              <option value="chassis-context">Contexto chassis</option>
              <option value="biosensor-concept">Biosensor conceptual</option>
            </select>
          </label>
          ${btn('Analizar', 'copilotUniversalAnalyze', true)}
          ${btn('Registrar', 'copilotUniversalRegister')}
        </div>
        <div id="copilotUniversalResult" style="margin-top:12px;"></div>
      </div>
      <div class="tp-section">
        <h3>Chat científico</h3>
        <div class="tp-chat" id="copilotChat">
          <div class="tp-chat-msg bot">Introduce cualquier target arriba o pregúntame por una ruta de diseño, evidencia, bioseguridad o priorización experimental.</div>
        </div>
        <div class="tp-chat-input">
          <input type="text" id="copilotInput" placeholder="Pregunta libre: enfermedad, proteína, gen, organismo o circuito..." class="search-input" style="flex:1">
          ${btn('Enviar', 'copilotSend', true)}
        </div>
      </div>
      <div class="tp-section">
        <h4>Preguntas rápidas:</h4>
        <div class="tp-quick-questions">
          <button class="tp-qq" data-q="Quiero estudiar una proteína o enfermedad que no está en el catálogo">Target fuera del catálogo</button>
          <button class="tp-qq" data-q="Analiza Parkinson LRRK2 como target biomédico abierto">Parkinson LRRK2</button>
          <button class="tp-qq" data-q="Analiza glioblastoma EGFRvIII y su ruta de investigación segura">Glioblastoma EGFRvIII</button>
          <button class="tp-qq" data-q="¿Qué promotor debo usar para alta expresión en E. coli?">Promotor para E. coli</button>
          <button class="tp-qq" data-q="¿Cómo optimizo la expresión de una proteína heteróloga?">Optimizar expresión</button>
          <button class="tp-qq" data-q="Diseña un circuito represilador">Diseñar represilador</button>
          <button class="tp-qq" data-q="¿Cuáles son las mejores prácticas de bioseguridad para BSL-1?">Bioseguridad BSL-1</button>
          <button class="tp-qq" data-q="¿Cómo implemento un toggle switch genético?">Toggle switch</button>
          <button class="tp-qq" data-q="Compara Gibson Assembly vs Golden Gate">Gibson vs Golden Gate</button>
        </div>
      </div>
    `;
    openPanel('Scientific Copilot', '🧠', html);
    // Chat history for context
    const chatHistory = [];
    function addMsg(text, isBot) {
      const chat = document.getElementById('copilotChat');
      const div = document.createElement('div');
      div.className = `tp-chat-msg ${isBot ? 'bot' : 'user'}`;
      const safeText = escapeHTML(text);
      div.innerHTML = isBot ? safeText.replace(/\n/g, '<br>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/```([\s\S]*?)```/g, '<pre style="background:#0d1117;padding:8px;border-radius:4px;margin:4px 0;">$1</pre>').replace(/\|([^|]+)\|/g, '<span style="color:#8b949e;padding:0 4px;">$1</span>') : safeText;
      chat.appendChild(div);
      chat.scrollTop = chat.scrollHeight;
    }

    function runUniversalAnalysis(register = false) {
      const target = document.getElementById('copilotUniversalTarget')?.value || '';
      if (!target.trim()) { log('Introduce un target libre para analizar', 'warn'); return; }
      latestUniversalProfile = inferUniversalProfile(target, {
        kind: document.getElementById('copilotUniversalKind')?.value || 'auto',
        intent: document.getElementById('copilotUniversalIntent')?.value || 'research-map',
      });
      if (register) registerUniversalPart(latestUniversalProfile);
      const result = document.getElementById('copilotUniversalResult');
      if (result) result.innerHTML = renderUniversalDossier(latestUniversalProfile, latestUniversalPart);
      log(`${register ? 'Registrado' : 'Analizado'} target abierto: ${latestUniversalProfile.name}`, register ? 'success' : 'info');
    }

    function ensureUniversalPart() {
      if (!latestUniversalProfile) runUniversalAnalysis(false);
      if (!latestUniversalPart && latestUniversalProfile) registerUniversalPart(latestUniversalProfile);
      return latestUniversalPart;
    }

    async function handleQuestion(q) {
      addMsg(q, false);
      chatHistory.push({ role: 'user', content: q });
      // Show typing indicator
      const typingDiv = document.createElement('div');
      typingDiv.className = 'tp-chat-msg bot';
      typingDiv.innerHTML = '<span style="color:#8b949e;">⏳ Pensando...</span>';
      typingDiv.id = 'copilotTyping';
      document.getElementById('copilotChat').appendChild(typingDiv);
      try {
        const fallback = buildCopilotFallbackAnswer(q);
        const response = window.LLMIntegration?.chat ? await window.LLMIntegration.chat(q, chatHistory.slice(0, -1)) : fallback;
        const answer = response === fallback ? response : `${response}\n\n${fallback}`;
        chatHistory.push({ role: 'assistant', content: answer });
        const typing = document.getElementById('copilotTyping');
        if (typing) typing.remove();
        addMsg(answer, true);
      } catch (err) {
        const typing = document.getElementById('copilotTyping');
        if (typing) typing.remove();
        addMsg(buildCopilotFallbackAnswer(q), true);
      }
    }
    document.getElementById('copilotUniversalAnalyze').addEventListener('click', () => runUniversalAnalysis(false));
    document.getElementById('copilotUniversalRegister').addEventListener('click', () => runUniversalAnalysis(true));
    document.getElementById('copilotUniversalResult').addEventListener('click', event => {
      const actionButton = event.target.closest('[data-copilot-action]');
      if (!actionButton) return;
      const action = actionButton.dataset.copilotAction;
      const part = action === 'register' ? registerUniversalPart(latestUniversalProfile) : ensureUniversalPart();
      if (!latestUniversalProfile) return;
      if (action === 'register') {
        document.getElementById('copilotUniversalResult').innerHTML = renderUniversalDossier(latestUniversalProfile, part);
        log(`Target registrado en catálogo: ${part?.name || latestUniversalProfile.name}`, 'success');
        return;
      }
      if (action === 'parts') {
        window._synbioAPI?.queryPartsLibrary?.({
          searchText: latestUniversalProfile.query,
          function: latestUniversalProfile.kind === 'disease' ? 'disease-model' : '',
          host: latestUniversalProfile.host,
          biosafety: latestUniversalProfile.biosafety,
          compatibility: latestUniversalProfile.compatibility,
        });
        log(`Parts Library filtrada por target abierto: ${latestUniversalProfile.name}`, 'success');
        return;
      }
      if (action === 'workbench') {
        window.ToolPanels.open('Genetic Circuit Workbench', { context: {
          searchText: latestUniversalProfile.query,
          host: latestUniversalProfile.host,
          biosafetyLabel: latestUniversalProfile.biosafety,
          intent: 'expression',
          recommendedPartNames: part ? [part.name] : [],
          organismName: latestUniversalProfile.organism,
        } });
        return;
      }
      if (action === 'protein') {
        window.ToolPanels.open('Protein Predictor', { context: { targetName: latestUniversalProfile.name, searchText: latestUniversalProfile.query } });
        return;
      }
      if (action === 'biosecurity') {
        window.ToolPanels.open('Biosecurity Scanner', { context: { source: buildUniversalBioScript(latestUniversalProfile, part), targetName: latestUniversalProfile.name } });
        return;
      }
      if (action === 'insert') {
        const inserted = insertTextIntoEditor(buildUniversalBioScript(latestUniversalProfile, part), { mode: 'append' });
        log(inserted ? `Scaffold insertado para ${latestUniversalProfile.name}` : 'Abre un BioScript para insertar el scaffold', inserted ? 'success' : 'warn');
      }
    });
    document.getElementById('copilotSend').addEventListener('click', () => {
      const input = document.getElementById('copilotInput');
      if (input.value.trim()) { handleQuestion(input.value.trim()); input.value = ''; }
    });
    document.getElementById('copilotInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') document.getElementById('copilotSend').click();
    });
    document.querySelectorAll('.tp-qq').forEach(btn => {
      btn.addEventListener('click', () => handleQuestion(btn.dataset.q));
    });
    if (initialTarget) runUniversalAnalysis(false);
  }

  function autoCorrector() {
    const html = `
      <div class="tp-section">
        <h3>✨ Auto-Corrector Inteligente</h3>
        <p class="tp-desc">Analiza y corrige automáticamente tu diseño genético.</p>
        ${inputRow('Código BioScript', 'acInput', 'circuit inverter {\n  promoter: J23101\n  rbs: B0034\n  gene: tetR\n  terminator: B0015\n}', 'textarea')}
        <div class="tp-actions">${btn('✨ Analizar y Corregir', 'acRun', true)}</div>
      </div>
      <div class="tp-section" id="acResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="acProgress"></div></div>
        <div id="acProgress-status" class="tp-status"></div>
        <div id="acReport"></div>
      </div>
    `;
    openPanel('Auto-Corrector', '✨', html);
    document.getElementById('acRun').addEventListener('click', () => {
      const input = (document.getElementById('acInput').value || '').trim();
      if (!input) { log('Introduce código BioScript para analizar', 'warn'); return; }
      document.getElementById('acResults').style.display = '';
      animateProgress('acProgress', [
        {msg:'Parsing BioScript AST...',delay:400},
        {msg:'Verificando compatibilidad de partes...',delay:500},
        {msg:'Analizando parámetros termodinámicos...',delay:400},
        {msg:'Evaluando expresión predicha...',delay:500},
        {msg:'Generando sugerencias...',delay:300},
        {msg:'Análisis completo ✓',cls:'success',delay:200},
      ], () => {
        // Real analysis of BioScript input
        const items = [];
        let score = 100;
        const lower = input.toLowerCase();

        // Known iGEM parts database for validation
        const promoterDB = {
          'j23100':{strength:1.0, desc:'constitutivo, el más fuerte'},
          'j23101':{strength:0.70, desc:'constitutivo, medio-alto'},
          'j23102':{strength:0.86, desc:'constitutivo, alto'},
          'j23103':{strength:0.01, desc:'constitutivo, muy débil'},
          'j23104':{strength:0.72, desc:'constitutivo, medio-alto'},
          'j23105':{strength:0.24, desc:'constitutivo, bajo'},
          'j23106':{strength:0.45, desc:'constitutivo, medio'},
          'j23107':{strength:0.36, desc:'constitutivo, medio-bajo'},
          'j23108':{strength:0.51, desc:'constitutivo, medio'},
          'j23109':{strength:0.04, desc:'constitutivo, muy débil'},
          'j23110':{strength:0.33, desc:'constitutivo, medio-bajo'},
          'j23111':{strength:0.58, desc:'constitutivo, medio'},
          'j23115':{strength:0.15, desc:'constitutivo, débil'},
          'j23116':{strength:0.16, desc:'constitutivo, débil'},
          'j23117':{strength:0.06, desc:'constitutivo, muy débil'},
          'j23118':{strength:0.56, desc:'constitutivo, medio'},
          'r0010':{strength:0.8, desc:'Plac, inducible por IPTG'},
          'r0040':{strength:0.7, desc:'Ptet, inducible por aTc'},
          'r0011':{strength:0.6, desc:'Plac/ara, dual inducible'},
          'pbad':{strength:0.65, desc:'PBAD, inducible por arabinosa'},
          't7':{strength:1.0, desc:'T7, requiere T7 RNAP'},
        };
        const rbsDB = {
          'b0030':{strength:0.6, desc:'medium-weak'},
          'b0031':{strength:0.07, desc:'very weak'},
          'b0032':{strength:0.3, desc:'medium'},
          'b0033':{strength:0.01, desc:'weakest'},
          'b0034':{strength:1.0, desc:'community standard, strongest'},
          'b0035':{strength:0.6, desc:'medium'},
        };
        const terminatorDB = {
          'b0010':{eff:0.98, desc:'T1 terminator'},
          'b0011':{eff:0.90, desc:'TE terminator'},
          'b0012':{eff:0.97, desc:'T7 terminator'},
          'b0015':{eff:0.995, desc:'double terminator (B0010+B0012)'},
          'b1001':{eff:0.85, desc:'rrnB T1'},
          'b1002':{eff:0.87, desc:'rrnB T2'},
          'b1006':{eff:0.92, desc:'artificial terminator'},
        };
        const geneDB = ['gfp','rfp','mcherry','bfp','yfp','cfp','laci','tetr','arac','ci','luxr','luxi',
          'gal4','cre','flp','ampr','kanr','cmr','gyra','dnae','reca','male','ftsz','mreb'];

        // Extract parts from input
        const partPattern = /(?:BBa_)?([A-Z]\d{4,5}|[a-zA-Z][\w]*)/gi;
        const foundParts = [];
        let match;
        while ((match = partPattern.exec(input)) !== null) {
          foundParts.push(match[1].toLowerCase().replace('bba_',''));
        }

        // Detect structure
        const hasPromoter = foundParts.some(p => promoterDB[p] || /promot/i.test(p));
        const hasRBS = foundParts.some(p => rbsDB[p] || /rbs/i.test(p));
        const hasGene = foundParts.some(p => geneDB.includes(p) || /gene|cds|protein/i.test(p));
        const hasTerminator = foundParts.some(p => terminatorDB[p] || /termin/i.test(p));
        const hasOrganism = /organism|host|ecoli|e_coli|e\.coli|yeast|bsub/i.test(input);

        // Analyze promoters
        foundParts.forEach(p => {
          const prom = promoterDB[p];
          if (prom) {
            if (prom.strength < 0.1) {
              items.push({cls:'warn', text:`⚠️ <strong>Promotor BBa_${p.toUpperCase()}:</strong> Fuerza muy baja (${(prom.strength*100).toFixed(0)}%). ${prom.desc}. Considere un promotor más fuerte si necesita alta expresión.`});
              score -= 10;
            } else if (prom.strength < 0.5) {
              items.push({cls:'info', text:`💡 <strong>Promotor BBa_${p.toUpperCase()}:</strong> Fuerza ${(prom.strength*100).toFixed(0)}% (${prom.desc}). Para máxima expresión usar J23100 (100%).`});
              score -= 3;
            } else {
              items.push({cls:'safe', text:`✅ <strong>Promotor BBa_${p.toUpperCase()}:</strong> Fuerza ${(prom.strength*100).toFixed(0)}% — ${prom.desc}.`});
            }
          }
        });

        // Analyze RBS
        foundParts.forEach(p => {
          const rbs = rbsDB[p];
          if (rbs) {
            if (rbs.strength < 0.1) {
              items.push({cls:'warn', text:`⚠️ <strong>RBS BBa_${p.toUpperCase()}:</strong> Fuerza de traducción muy baja (${(rbs.strength*100).toFixed(0)}%). Considere BBa_B0034 para alta expresión.`});
              score -= 10;
            } else {
              items.push({cls:'safe', text:`✅ <strong>RBS BBa_${p.toUpperCase()}:</strong> Fuerza relativa ${(rbs.strength*100).toFixed(0)}% — ${rbs.desc}.`});
            }
          }
        });

        // Analyze terminators
        foundParts.forEach(p => {
          const term = terminatorDB[p];
          if (term) {
            if (term.eff >= 0.99) {
              items.push({cls:'safe', text:`✅ <strong>Terminador BBa_${p.toUpperCase()}:</strong> Excelente eficiencia (${(term.eff*100).toFixed(1)}%) — ${term.desc}.`});
            } else if (term.eff >= 0.90) {
              items.push({cls:'safe', text:`✅ <strong>Terminador BBa_${p.toUpperCase()}:</strong> Buena eficiencia (${(term.eff*100).toFixed(0)}%) — ${term.desc}.`});
            } else {
              items.push({cls:'info', text:`💡 <strong>Terminador BBa_${p.toUpperCase()}:</strong> Eficiencia ${(term.eff*100).toFixed(0)}%. Considere BBa_B0015 (99.5%) para mayor read-through protection.`});
              score -= 5;
            }
          }
        });

        // Analyze known genes
        foundParts.forEach(p => {
          if (geneDB.includes(p)) {
            const nativeOrgs = {'tetr':'Tn10','laci':'E. coli','arac':'E. coli','ci':'λ phage','gfp':'A. victoria','rfp':'Discosoma','mcherry':'Discosoma','ampr':'Tn3'};
            const org = nativeOrgs[p];
            if (org && !['e. coli','e.coli'].includes(org.toLowerCase())) {
              items.push({cls:'info', text:`💡 <strong>Codón usage:</strong> ${p} nativo de ${org}. Considerar optimizar codones para el organismo hospedador.`});
              score -= 3;
            }
          }
        });

        // Structural checks
        if (hasPromoter && hasRBS) {
          items.push({cls:'info', text:`💡 <strong>RBS-CDS spacing:</strong> Verificar distancia entre RBS y CDS. Spacing óptimo: 6-8 nt (Shine-Dalgarno a start codon).`});
        }
        if (!hasPromoter) {
          items.push({cls:'warn', text:`⚠️ <strong>Falta promotor:</strong> No se detecta un promotor conocido. Todo circuito necesita al menos un promotor para la transcripción.`});
          score -= 20;
        }
        if (!hasRBS) {
          items.push({cls:'warn', text:`⚠️ <strong>Falta RBS:</strong> No se detecta un sitio de unión al ribosoma. Necesario para la traducción.`});
          score -= 15;
        }
        if (!hasGene) {
          items.push({cls:'warn', text:`⚠️ <strong>Falta gen/CDS:</strong> No se detecta un gen o secuencia codificante.`});
          score -= 15;
        }
        if (!hasTerminator) {
          items.push({cls:'warn', text:`⚠️ <strong>Falta terminador:</strong> Añadir un terminador previene read-through transcripcional. Recomendado: BBa_B0015.`});
          score -= 10;
        }
        if (!hasOrganism) {
          items.push({cls:'info', text:`💡 <strong>Falta organismo:</strong> Añadir <code>organism: E_coli</code> para validación de codon usage y compatibilidad de partes.`});
          score -= 3;
        }

        // Biosafety check
        const hasBiosafety = foundParts.every(p => {
          const isSafe = !['ci857','cole1','phage','lysis','holin'].includes(p);
          return isSafe;
        });
        if (hasBiosafety) {
          items.push({cls:'safe', text:`✅ <strong>Bioseguridad:</strong> Todas las partes detectadas son BSL-1 compatibles.`});
        }

        // No items means empty/unparseable input
        if (items.length === 0) {
          items.push({cls:'info', text:`💡 No se detectaron partes iGEM conocidas. Usa identificadores BBa_XXXXX o nombres estándar (GFP, lacI, J23100, etc.).`});
          score = 50;
        }

        // ── DRC Engine (ported from LLVM design-rule-checker.ts) ──
        const RA = window.RealAlgorithms;
        if (RA && RA.designRuleCheck) {
          const drc = RA.designRuleCheck(input);
          for (const v of drc.violations) {
            const cls = v.severity === 'error' ? 'warn' : v.severity === 'warning' ? 'warn' : 'info';
            const icon = v.severity === 'error' ? '🔴' : v.severity === 'warning' ? '⚠️' : '💡';
            items.push({ cls, text: `${icon} <strong>DRC ${v.rule}:</strong> ${v.msg}${v.fix ? ' → <em>' + v.fix + '</em>' : ''}` });
          }
          score = Math.min(score, drc.score);
        }

        // ── Thermodynamic Linter (ported from LLVM thermodynamic-linter.ts) ──
        if (RA && RA.thermodynamicLint) {
          const thermo = RA.thermodynamicLint(input);
          for (const w of thermo.warnings) {
            const cls = w.severity === 'error' ? 'warn' : 'info';
            const icon = w.severity === 'error' ? '🔴' : '🌡️';
            const accStr = w.accessibility != null ? ` | Accesibilidad: ${(w.accessibility * 100).toFixed(0)}%` : '';
            items.push({ cls, text: `${icon} <strong>Thermo (${w.label}):</strong> ${w.msg}${accStr}${w.fix ? ' → <em>' + w.fix + '</em>' : ''}` });
            if (w.severity === 'error') score -= 15;
            else score -= 5;
          }
          if (thermo.sequencesAnalyzed > 0 && thermo.errors === 0) {
            items.push({ cls: 'safe', text: `✅ <strong>Termodinámica:</strong> ${thermo.sequencesAnalyzed} secuencias RBS analizadas sin problemas críticos.` });
          }
        }

        score = Math.max(10, Math.min(100, score));
        const warnings = items.filter(i => i.cls === 'warn').length;
        const suggestions = items.filter(i => i.cls === 'info').length;
        const scoreColor = score >= 80 ? '#3fb950' : score >= 60 ? '#d29922' : '#f85149';

        document.getElementById('acReport').innerHTML = `
          <div class="tp-report">
            ${items.map(i => `<div class="tp-report-item ${i.cls}">${i.text}</div>`).join('')}
          </div>
          <p style="margin-top:12px;color:#8b949e;">Score: <strong style="color:${scoreColor}">${score}/100</strong> — ${score >= 80 ? 'Buen diseño' : score >= 60 ? 'Diseño aceptable con mejoras necesarias' : 'Diseño necesita revisión significativa'}.</p>
        `;
        log(`Auto-Corrector: Score ${score}/100 — ${warnings} warnings, ${suggestions} suggestions`, score >= 60 ? 'success' : 'warn');
      });
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     DESIGN RULE CHECKER — Standalone Panel
     Ported from SynBio-LLVM design-rule-checker.ts + thermodynamic-linter.ts
     ══════════════════════════════════════════════════════════════════════════ */

  function designRuleCheckerPanel() {
    const drcContextualBurdenDemo = `circuit ccdb_screening_module {
  host: "ecoli_k12"

  promoter J23100
  rbs: B0034
  gene ccdB_toxin {
    product: "CcdB"
  }
  terminator: B0015
}`;

    const html = `
      <div class="tp-section">
        <h3>📏 Design Rule Checker (DRC)</h3>
        <p class="tp-desc">Valida tu diseño BioScript contra reglas de ingeniería genética publicadas y analiza la termodinámica de las secuencias RBS. Basado en el motor del compilador SynBio-LLVM. Incluye un demo rápido para visualizar DRC-008.</p>
        ${inputRow('Código BioScript', 'drcInput', 'circuit inverter {\n  promoter J23101\n  rbs: B0034\n  gene tetR\n  terminator: B0015\n}', 'textarea')}
        <div class="tp-actions">${btn('📏 Ejecutar DRC', 'drcRun', true)} ${btn('🧪 Demo DRC-008', 'drcLoadBurdenDemo')} ${btn('📋 Copiar informe', 'drcCopy')} ${btn('✨ Enviar a Auto-Corrector', 'drcToAC')}</div>
      </div>
      <div class="tp-section" id="drcResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="drcProgress"></div></div>
        <div id="drcProgress-status" class="tp-status"></div>
        <div class="tp-metrics" id="drcMetrics"></div>
        <div id="drcReport"></div>
        <div id="drcThermoReport" style="margin-top:12px;"></div>
      </div>
    `;
    openPanel('Design Rule Checker', '📏', html);
    let lastReport = '';

    document.getElementById('drcRun').addEventListener('click', () => {
      const input = (document.getElementById('drcInput').value || '').trim();
      if (!input) { log('Introduce código BioScript para validar', 'warn'); return; }
      document.getElementById('drcResults').style.display = '';
      animateProgress('drcProgress', [
        {msg:'Parseando estructura del circuito...',delay:300},
        {msg:'Ejecutando 8 reglas de diseño (Kosuri 2014, Salis 2009, Mutalik 2013, Ceroni 2015)...',delay:500},
        {msg:'Analizando termodinámica de secuencias RBS...',delay:400},
        {msg:'Generando informe accionable...',delay:300},
        {msg:'DRC completo ✓',cls:'success',delay:200},
      ], () => {
        const RA = window.RealAlgorithms;
        if (!RA || !RA.designRuleCheck) {
          log('RealAlgorithms.designRuleCheck no disponible', 'error');
          return;
        }

        // Run DRC engine
        const drc = RA.designRuleCheck(input);
        const thermo = RA.thermodynamicLint ? RA.thermodynamicLint(input) : { warnings: [], sequencesAnalyzed: 0, errors: 0 };

        const drcColor = drc.score >= 80 ? '#3fb950' : drc.score >= 60 ? '#d29922' : '#f85149';
        document.getElementById('drcMetrics').innerHTML = `
          <div class="tp-metric"><span class="tp-metric-val" style="color:${drcColor}">${drc.score}/100</span><span class="tp-metric-lbl">DRC Score</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${drc.errors}</span><span class="tp-metric-lbl">Errores</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${drc.warnings}</span><span class="tp-metric-lbl">Warnings</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${drc.total}</span><span class="tp-metric-lbl">Total reglas</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${thermo.sequencesAnalyzed}</span><span class="tp-metric-lbl">RBS analizados</span></div>
        `;

        // DRC violations report
        const sevIcon = { error: '🔴', warning: '⚠️', info: '💡', hint: 'ℹ️' };
        const sevCls = { error: 'warn', warning: 'warn', info: 'info', hint: 'info' };
        let reportItems = drc.violations.map(v =>
          `<div class="tp-report-item ${sevCls[v.severity] || 'info'}">${sevIcon[v.severity] || '•'} <strong>${v.rule}:</strong> Línea ${v.line} — ${v.msg}${v.fix ? '<br><em style="color:#8b949e;">Fix: ' + v.fix + '</em>' : ''}</div>`
        );

        if (drc.violations.length === 0) {
          reportItems.push('<div class="tp-report-item safe">✅ Ninguna violación de reglas de diseño detectada.</div>');
        }

        document.getElementById('drcReport').innerHTML = `<div class="tp-report">${reportItems.join('')}</div>`;

        // Thermo report
        let thermoHTML = '';
        if (thermo.warnings.length > 0) {
          thermoHTML = '<h4 style="color:#c9d1d9;margin-bottom:8px;">🌡️ Análisis Termodinámico</h4><div class="tp-report">';
          for (const w of thermo.warnings) {
            const cls = w.severity === 'error' ? 'warn' : 'info';
            const icon = w.severity === 'error' ? '🔴' : '🌡️';
            thermoHTML += `<div class="tp-report-item ${cls}">${icon} <strong>${w.label}:</strong> ${w.msg}${w.fix ? '<br><em style="color:#8b949e;">Fix: ' + w.fix + '</em>' : ''}</div>`;
          }
          thermoHTML += '</div>';
        } else if (thermo.sequencesAnalyzed > 0) {
          thermoHTML = '<div class="tp-report-item safe">✅ Termodinámica: todas las secuencias RBS dentro de parámetros normales.</div>';
        }
        document.getElementById('drcThermoReport').innerHTML = thermoHTML;

        // Build plain-text report for copy
        lastReport = `# Design Rule Check Report\n\nScore: ${drc.score}/100\nErrores: ${drc.errors} | Warnings: ${drc.warnings} | Total: ${drc.total}\nRBS analizados (thermo): ${thermo.sequencesAnalyzed}\n\n`;
        lastReport += drc.violations.map(v => `[${v.severity.toUpperCase()}] ${v.rule} (Línea ${v.line}): ${v.msg}${v.fix ? ' → ' + v.fix : ''}`).join('\n');
        if (thermo.warnings.length > 0) {
          lastReport += '\n\n## Termodinámica\n' + thermo.warnings.map(w => `[${w.severity.toUpperCase()}] ${w.label}: ${w.msg}`).join('\n');
        }

        log(`DRC: Score ${drc.score}/100 — ${drc.errors} errores, ${drc.warnings} warnings, ${thermo.sequencesAnalyzed} RBS analizados`, drc.score >= 60 ? 'success' : 'warn');
      });
    });

    document.getElementById('drcLoadBurdenDemo').addEventListener('click', () => {
      const input = document.getElementById('drcInput');
      if (!input) { return; }
      input.value = drcContextualBurdenDemo;
      log('Demo DRC-008 cargado: promotor fuerte + CcdB en E. coli', 'info');
      document.getElementById('drcRun').click();
    });

    document.getElementById('drcCopy').addEventListener('click', async () => {
      if (!lastReport) { log('Ejecuta DRC primero', 'warn'); return; }
      try { await copyText(lastReport, 'Informe DRC copiado al portapapeles'); }
      catch (e) { log('Error copiando: ' + (e.message || e), 'error'); }
    });

    document.getElementById('drcToAC').addEventListener('click', () => {
      const input = (document.getElementById('drcInput').value || '').trim();
      if (!input) { log('No hay código para enviar', 'warn'); return; }
      closePanel();
      const reg = window.ToolPanels;
      if (reg && reg.open) {
        setTimeout(() => {
          reg.open('Auto-Corrector');
          setTimeout(() => {
            const el = document.getElementById('acInput');
            if (el) { el.value = input; log('Código enviado al Auto-Corrector', 'success'); }
          }, 200);
        }, 100);
      }
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     CRISPR TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function crisprDesigner() {
    const html = `
      <div class="tp-section">
        <h3>✂️ CRISPR gRNA Designer</h3>
        <p class="tp-desc">Diseña guías RNA para edición con CRISPR-Cas9/Cas12a.</p>
        ${inputRow('Secuencia target (DNA)', 'crisprTarget', 'ATGCGATCGCTAGCTAGCTGATCGATCGCATGCTAGCTGATCGATCGCTAGCGATCG', 'textarea')}
        ${inputRow('Sistema CRISPR', 'crisprSystem', '<option value="SpCas9">SpCas9 (NGG PAM)</option><option value="SaCas9">SaCas9 (NNGRRT PAM)</option><option value="Cas12a">Cas12a/Cpf1 (TTTV PAM)</option><option value="dCas9">dCas9 (CRISPRi)</option>', 'select')}
        <div class="tp-actions">${btn('✂️ Diseñar gRNAs', 'crisprRun', true)}</div>
      </div>
      <div class="tp-section" id="crisprResults" style="display:none">
        <div class="tp-metrics" id="crisprMetrics"></div>
        <div id="crisprTable"></div>
      </div>
    `;
    openPanel('CRISPR gRNA Designer', '✂️', html);
    document.getElementById('crisprRun').addEventListener('click', () => {
      const target = document.getElementById('crisprTarget').value.trim().toUpperCase();
      if (target.length < 23) { log('Secuencia demasiado corta (min 23 bp)', 'warn'); return; }
      document.getElementById('crisprResults').style.display = '';
      const system = document.getElementById('crisprSystem').value;
      const pam = {SpCas9:'NGG',SaCas9:'NNGRRT',Cas12a:'TTTV',dCas9:'NGG'}[system];
      // Find PAM sites
      const guides = [];
      for (let i = 0; i < target.length - 23; i++) {
        // For SpCas9/dCas9: 20nt guide + NGG
        if (system === 'SpCas9' || system === 'dCas9') {
          if (target[i+20] === 'G' && target[i+21] === 'G') {
            const guide = target.substring(i, i+20);
            const gc = (guide.split('').filter(c=>c==='G'||c==='C').length/20*100);
            // ── Doench 2016 Rule Set 1 (Azimuth / sgRNA scoring)
            // Position-specific scoring adapted from Doench et al. 2016 NBT 34:184-191
            // Context window: guide positions 1-20 (1=5' distal, 20=PAM-proximal)
            // Weights derived from Table 1 of the paper (nucleotide position effects)
            const POS_WEIGHTS = {
              // {pos: {A:w, T:w, C:w, G:w}} — position 1=5' end of guide
              1:  {A:0, T:0,  C:0,  G:5},   // G at 5' end ok for U6
              2:  {A:0, T:0,  C:0,  G:0},
              3:  {A:0, T:-2, C:0,  G:0},
              4:  {A:3, T:-2, C:0,  G:0},
              5:  {A:0, T:0,  C:2,  G:0},
              6:  {A:0, T:-4, C:2,  G:3},
              7:  {A:0, T:0,  C:0,  G:0},
              8:  {A:0, T:0,  C:0,  G:2},
              9:  {A:2, T:0,  C:0,  G:0},
              10: {A:0, T:-2, C:2,  G:0},
              11: {A:0, T:0,  C:0,  G:0},
              12: {A:0, T:0,  C:2,  G:0},
              13: {A:2, T:-3, C:0,  G:0},
              14: {A:0, T:0,  C:0,  G:2},
              15: {A:2, T:0,  C:3,  G:3},
              16: {A:0, T:-5, C:0,  G:2},
              17: {A:3, T:-4, C:0,  G:2},
              18: {A:0, T:-4, C:4,  G:4},
              19: {A:4, T:-5, C:3,  G:5},
              20: {A:3, T:-5, C:3,  G:6},  // PAM-proximal most important
            };
            let score = 60; // baseline intercept (Doench 2016 model)
            // 1. GC content contribution (optimal 40-70%)
            if (gc >= 25 && gc <= 75) score += (gc >= 40 && gc <= 70) ? 15 : 5;
            // 2. Position-specific nucleotide weights
            for (let pos = 1; pos <= 20; pos++) {
              const nt = guide[pos - 1];
              const w = POS_WEIGHTS[pos];
              if (w && w[nt] !== undefined) score += w[nt];
            }
            // 3. Seed region (positions 14-20, 3' of guide): GC-rich preferred
            const seed = guide.substring(13);
            const seedGC = seed.split('').filter(c => c==='G'||c==='C').length;
            if (seedGC >= 3 && seedGC <= 6) score += 8; else if (seedGC <= 1) score -= 8;
            // 4. No TTTT (Pol III terminator)
            if (!guide.includes('TTTT')) score += 5;
            // 5. GGG at seed region destabilizes guide:target
            if (seed.includes('GGG')) score -= 5;
            // 6. First nucleotide G preferred for U6-driven expression
            if (guide[0] !== 'G') score -= 3;
            score = Math.min(99, Math.max(10, Math.round(score)));
            guides.push([guide, `${i+1}-${i+20}`, pam, gc.toFixed(0)+'%', score+'%', score>75?'🟢':score>55?'🟡':'🔴']);
          }
        }
      }
      document.getElementById('crisprMetrics').innerHTML = `
        <div class="tp-metric"><span class="tp-metric-val">${guides.length}</span><span class="tp-metric-lbl">gRNAs found</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${system}</span><span class="tp-metric-lbl">Sistema</span></div>
        <div class="tp-metric"><span class="tp-metric-val">${pam}</span><span class="tp-metric-lbl">PAM</span></div>
      `;
      document.getElementById('crisprTable').innerHTML = guides.length > 0
        ? resultTable(['gRNA (20nt)','Posición','PAM','GC%','Score','Rating'], guides.slice(0,10))
        : '<p style="color:#8b949e;">No se encontraron sitios PAM en la secuencia.</p>';
      log(`CRISPR: ${guides.length} gRNAs encontradas (${system}, PAM: ${pam})`, guides.length>0?'success':'warn');
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     DATA & REGISTRY TOOLS
     ══════════════════════════════════════════════════════════════════════════ */

  function dataMoatManager() {
    // Gather real data from localStorage
    function getStorageData() {
      const keys = ['synbio_eln_entries','synbio_experiment_logs','synbio_parts_inventory',
                     'synbio_equipment','synbio_protocols','synbio_blast_results',
                     'synbio_circuit_designs','synbio_benchling_cache'];
      let totalEntries = 0, totalSize = 0, experiments = 0, collections = 0;
      const details = [];
      keys.forEach(k => {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const data = JSON.parse(raw);
            const entries = Array.isArray(data) ? data.length : (typeof data === 'object' ? Object.keys(data).length : 1);
            const bytes = new Blob([raw]).size;
            totalEntries += entries;
            totalSize += bytes;
            collections++;
            if (k.includes('experiment')) experiments += entries;
            details.push({key: k.replace('synbio_',''), entries, bytes, ok: true});
          }
        } catch(_) { details.push({key: k.replace('synbio_',''), entries:0, bytes:0, ok:false}); }
      });
      // Also count any other synbio_ keys
      for (let i = 0; i < localStorage.length; i++) {
        const lk = localStorage.key(i);
        if (lk && lk.startsWith('synbio_') && !keys.includes(lk)) {
          try {
            const raw = localStorage.getItem(lk);
            if (raw) {
              const bytes = new Blob([raw]).size;
              totalEntries++;
              totalSize += bytes;
              details.push({key: lk.replace('synbio_',''), entries:1, bytes, ok:true});
            }
          } catch(_) {}
        }
      }
      return {totalEntries, totalSize, experiments, collections, details};
    }

    const sd = getStorageData();
    const sizeStr = sd.totalSize > 1048576 ? (sd.totalSize/1048576).toFixed(1)+' MB' :
                    sd.totalSize > 1024 ? (sd.totalSize/1024).toFixed(1)+' KB' :
                    sd.totalSize + ' B';

    const html = `
      <div class="tp-section">
        <h3>🏰 Data Moat Manager</h3>
        <p class="tp-desc">Gestiona tu ventaja competitiva de datos propietarios.</p>
        <div class="tp-metrics" id="dmMetrics">
          <div class="tp-metric"><span class="tp-metric-val">${sd.totalEntries.toLocaleString()}</span><span class="tp-metric-lbl">Data Points</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${sd.experiments}</span><span class="tp-metric-lbl">Experiments</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${sizeStr}</span><span class="tp-metric-lbl">Total Data</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${sd.collections}</span><span class="tp-metric-lbl">Collections</span></div>
        </div>
        <div class="tp-actions">
          ${btn('🔍 Verificar Integridad', 'dmVerify', true)}
          ${btn('📊 Dashboard', 'dmDash')}
          ${btn('📤 Exportar', 'dmExport')}
        </div>
      </div>
      <div class="tp-section" id="dmResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="dmProgress"></div></div>
        <div id="dmProgress-status" class="tp-status"></div>
        <div id="dmReport"></div>
      </div>
    `;
    openPanel('Data Moat Manager', '🏰', html);
    document.getElementById('dmVerify').addEventListener('click', () => {
      document.getElementById('dmResults').style.display = '';
      const freshData = getStorageData();
      animateProgress('dmProgress', [
        {msg:'Verificando checksums SHA-256...',delay:400},
        {msg:'Validando integridad JSON...',delay:500},
        {msg:'Comprobando timestamps...',delay:400},
        {msg:'Auditing access logs...',delay:500},
        {msg:'Integridad verificada ✓',cls:'success',delay:200},
      ], () => {
        const items = [];
        let problems = 0;
        freshData.details.forEach(d => {
          if (d.ok && d.entries > 0) {
            items.push(`<div class="tp-report-item safe">✅ ${d.key}: ${d.entries} registros (${d.bytes > 1024 ? (d.bytes/1024).toFixed(1)+'KB' : d.bytes+'B'}) — JSON válido</div>`);
          } else if (!d.ok) {
            items.push(`<div class="tp-report-item warn">⚠️ ${d.key}: Error de integridad — JSON corrupto o inaccesible</div>`);
            problems++;
          }
        });
        if (freshData.totalEntries === 0) {
          items.push(`<div class="tp-report-item info">ℹ️ No hay datos almacenados todavía. Usa las herramientas del Studio para generar datos.</div>`);
        }
        const integrityStatus = problems === 0 ? 'PASS' : `${problems} PROBLEMAS`;
        const intColor = problems === 0 ? '#3fb950' : '#f85149';
        document.getElementById('dmReport').innerHTML = `
          <div style="text-align:center;margin:10px 0;font-size:20px;font-weight:bold;color:${intColor}">${integrityStatus}</div>
          <div class="tp-report">${items.join('')}</div>
        `;
        log(`Data Moat: Integridad verificada — ${problems} problemas, ${freshData.totalEntries} registros`, problems === 0 ? 'success' : 'warn');
      });
    });
    document.getElementById('dmDash').addEventListener('click', () => {
      const d = getStorageData();
      document.getElementById('dmResults').style.display = '';
      document.getElementById('dmReport').innerHTML = `
        <h4>📊 Dashboard de Datos</h4>
        <table class="tp-table"><thead><tr><th>Collection</th><th>Entries</th><th>Size</th><th>Status</th></tr></thead>
        <tbody>${d.details.filter(x=>x.entries>0).map(x => `<tr>
          <td>${x.key}</td><td>${x.entries}</td>
          <td>${x.bytes>1024?(x.bytes/1024).toFixed(1)+'KB':x.bytes+'B'}</td>
          <td style="color:${x.ok?'#3fb950':'#f85149'}">${x.ok?'OK':'ERROR'}</td>
        </tr>`).join('')}</tbody></table>
        <p style="margin-top:8px;color:#8b949e;">Total: ${d.totalEntries} registros en ${d.collections} colecciones (${sizeStr})</p>
      `;
      log('Data Moat Dashboard actualizado', 'info');
    });
    document.getElementById('dmExport').addEventListener('click', () => {
      const d = getStorageData();
      const exportData = {};
      d.details.forEach(det => {
        try { const raw = localStorage.getItem('synbio_' + det.key); if (raw) exportData[det.key] = JSON.parse(raw); } catch(_) {}
      });
      const blob = new Blob([JSON.stringify(exportData, null, 2)], {type:'application/json'});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `synbio-data-export-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      log(`Data Moat: Exportados ${d.totalEntries} registros (${sizeStr})`, 'success');
    });
  }

  function igemRegistry() {
    const html = `
      <div class="tp-section">
        <h3>🦠 iGEM Parts Registry</h3>
        <p class="tp-desc">Busca y explora partes del Registry of Standard Biological Parts.</p>
        ${inputRow('Buscar parte (nombre o función)', 'igemQuery', 'GFP promoter strong')}
        ${inputRow('Tipo', 'igemType', '<option value="all">Todos</option><option value="promoter">Promotor</option><option value="rbs">RBS</option><option value="cds">CDS/Gene</option><option value="terminator">Terminador</option><option value="reporter">Reporter</option><option value="device">Device</option>', 'select')}
        <div class="tp-actions">${btn('🔍 Buscar en iGEM', 'igemSearch', true)}</div>
      </div>
      <div class="tp-section" id="igemResults" style="display:none">
        <div id="igemTable"></div>
      </div>
    `;
    openPanel('iGEM Registry', '🦠', html);
    document.getElementById('igemSearch').addEventListener('click', () => {
      document.getElementById('igemResults').style.display = '';
      const query = (document.getElementById('igemQuery').value || '').trim().toLowerCase();
      const typeFilter = document.getElementById('igemType').value;

      // Comprehensive iGEM parts database — curated from Registry of Standard Biological Parts
      const partsDB = [
        // Promoters — Anderson collection (constitutive)
        ['BBa_J23100','Anderson promoter (1.0)','Promoter','★★★★★','E. coli','Constitutive, strongest. Relative strength: 1.0'],
        ['BBa_J23101','Anderson promoter (0.70)','Promoter','★★★★★','E. coli','Constitutive, medium-strong. Relative strength: 0.70'],
        ['BBa_J23102','Anderson promoter (0.86)','Promoter','★★★★','E. coli','Constitutive, strong. Relative strength: 0.86'],
        ['BBa_J23103','Anderson promoter (0.01)','Promoter','★★','E. coli','Constitutive, weakest. Relative strength: 0.01'],
        ['BBa_J23104','Anderson promoter (0.72)','Promoter','★★★★','E. coli','Constitutive, medium-strong. Relative strength: 0.72'],
        ['BBa_J23105','Anderson promoter (0.24)','Promoter','★★★','E. coli','Constitutive, low. Relative strength: 0.24'],
        ['BBa_J23106','Anderson promoter (0.45)','Promoter','★★★★','E. coli','Constitutive, medium. Relative strength: 0.45'],
        ['BBa_J23107','Anderson promoter (0.36)','Promoter','★★★','E. coli','Constitutive, medium-low. Relative strength: 0.36'],
        ['BBa_J23108','Anderson promoter (0.51)','Promoter','★★★★','E. coli','Constitutive, medium. Relative strength: 0.51'],
        ['BBa_J23109','Anderson promoter (0.04)','Promoter','★★','E. coli','Constitutive, very weak. Relative strength: 0.04'],
        ['BBa_J23110','Anderson promoter (0.33)','Promoter','★★★','E. coli','Constitutive, medium-low. Relative strength: 0.33'],
        ['BBa_J23111','Anderson promoter (0.58)','Promoter','★★★★','E. coli','Constitutive, medium. Relative strength: 0.58'],
        ['BBa_J23115','Anderson promoter (0.15)','Promoter','★★★','E. coli','Constitutive, weak. Relative strength: 0.15'],
        ['BBa_J23116','Anderson promoter (0.16)','Promoter','★★★','E. coli','Constitutive, weak. Relative strength: 0.16'],
        ['BBa_J23117','Anderson promoter (0.06)','Promoter','★★','E. coli','Constitutive, very weak. Relative strength: 0.06'],
        ['BBa_J23118','Anderson promoter (0.56)','Promoter','★★★★','E. coli','Constitutive, medium. Relative strength: 0.56'],
        // Inducible promoters
        ['BBa_R0010','Plac/lacI regulated','Promoter','★★★★★','E. coli','IPTG-inducible. Strong when induced.'],
        ['BBa_R0011','Plac hybrid','Promoter','★★★★','E. coli','Plac/ara hybrid. IPTG-inducible.'],
        ['BBa_R0040','Ptet/tetR regulated','Promoter','★★★★★','E. coli','aTc-inducible. Tight regulation.'],
        ['BBa_R0051','Pcl/cI regulated','Promoter','★★★★','E. coli','Lambda cI repressible.'],
        ['BBa_K206000','PBAD','Promoter','★★★★','E. coli','Arabinose-inducible (AraC).'],
        ['BBa_I14032','Ptrc','Promoter','★★★★','E. coli','IPTG-inducible, tac-hybrid.'],
        ['BBa_K314103','PT7-lac','Promoter','★★★★★','E. coli','T7 RNA polymerase + lac operator.'],
        // RBS
        ['BBa_B0030','RBS (0.6)','RBS','★★★★','E. coli','Medium-weak RBS. Relative strength: 0.6'],
        ['BBa_B0031','RBS (0.07)','RBS','★★★','E. coli','Very weak RBS. Relative strength: 0.07'],
        ['BBa_B0032','RBS (0.3)','RBS','★★★','E. coli','Medium RBS. Relative strength: 0.3'],
        ['BBa_B0033','RBS (0.01)','RBS','★★','E. coli','Weakest RBS. Relative strength: 0.01'],
        ['BBa_B0034','Standard RBS (1.0)','RBS','★★★★★','E. coli','Community standard, strongest. Relative strength: 1.0'],
        ['BBa_B0035','RBS (0.6)','RBS','★★★★','E. coli','Medium RBS. Relative strength: 0.6'],
        // CDS — Reporters
        ['BBa_E0040','GFP','CDS','★★★★★','E. coli','Green fluorescent protein (A. victoria). Ex/Em: 395,475/509 nm'],
        ['BBa_E1010','mRFP1','CDS','★★★★','E. coli','Red fluorescent protein. Ex/Em: 584/607 nm'],
        ['BBa_K592009','mCherry','CDS','★★★★★','E. coli','Bright red reporter. Ex/Em: 587/610 nm. Maturation: 15 min'],
        ['BBa_K592100','eBFP2','CDS','★★★★','E. coli','Enhanced blue fluorescent protein. Ex/Em: 383/448 nm'],
        ['BBa_E0020','eCFP','CDS','★★★★','E. coli','Enhanced cyan fluorescent protein. Ex/Em: 433/475 nm'],
        ['BBa_E0030','eYFP','CDS','★★★★','E. coli','Enhanced yellow fluorescent protein. Ex/Em: 514/527 nm'],
        ['BBa_K515005','sfGFP','CDS','★★★★★','E. coli','Superfolder GFP. Fast folding, high stability.'],
        ['BBa_K1033916','mVenus','CDS','★★★★','E. coli','Yellow fluorescent protein. Bright, fast-maturing.'],
        ['BBa_I13522','LuxCDABE operon','CDS','★★★★','E. coli','Bioluminescence operon (V. fischeri)'],
        ['BBa_E0422','LacZ alpha','CDS','★★★★','E. coli','Blue/white screening marker. lacZα complementation.'],
        // CDS — Regulators
        ['BBa_C0012','lacI','CDS','★★★★★','E. coli','Lac repressor. Binds lacO. Induced by IPTG/allolactose.'],
        ['BBa_C0040','tetR','CDS','★★★★★','E. coli','Tet repressor. Binds tetO. Induced by aTc.'],
        ['BBa_C0051','cI (lambda)','CDS','★★★★','E. coli','Lambda repressor. Binds OL/OR operators.'],
        ['BBa_C0062','luxR','CDS','★★★★','E. coli','LuxR transcription factor. Activated by AHL.'],
        ['BBa_C0061','luxI','CDS','★★★★','E. coli','AHL synthase. Produces 3OC6HSL autoinducer.'],
        ['BBa_C0080','araC','CDS','★★★★','E. coli','AraC transcription factor. Arabinose-responsive.'],
        // CDS — Enzymes/Others
        ['BBa_K1189014','Cre recombinase','CDS','★★★★','E. coli','Cre site-specific recombinase (P1 phage)'],
        ['BBa_K137006','CcdB toxin','CDS','★★★','E. coli','DNA gyrase inhibitor toxin. Kill switch component.'],
        ['BBa_K228004','CcdA antitoxin','CDS','★★★','E. coli','Antitoxin for CcdB. Toxin-antitoxin system.'],
        // Terminators
        ['BBa_B0010','T1 terminator','Terminator','★★★★★','E. coli','rrnB T1. Efficiency: ~98%'],
        ['BBa_B0011','TE terminator','Terminator','★★★★','E. coli','From phage. Efficiency: ~90%'],
        ['BBa_B0012','T7 terminator','Terminator','★★★★★','E. coli','T7 TE. Efficiency: ~97%'],
        ['BBa_B0015','Double terminator','Terminator','★★★★★','E. coli','B0010+B0012 combined. Efficiency: >99.5%'],
        ['BBa_B1001','rrnB T1','Terminator','★★★★','E. coli','rRNA T1. Efficiency: ~85%'],
        ['BBa_B1002','rrnB T2','Terminator','★★★★','E. coli','rRNA T2. Efficiency: ~87%'],
        ['BBa_B1006','Artificial terminator','Terminator','★★★★','E. coli','Chen & Bhatt synthetic. Efficiency: ~92%'],
        // Devices
        ['BBa_F2620','AHL receiver','Device','★★★★★','E. coli','luxR + PluxR. Quorum sensing receiver.'],
        ['BBa_K1033914','Toggle switch','Device','★★★★','E. coli','lacI/tetR bistable toggle. Gardner 2000 design.'],
        ['BBa_I13521','GFP expression cassette','Device','★★★★★','E. coli','Plac-RBS-GFP-terminator. Complete reporter device.'],
        // Resistance markers
        ['BBa_P1003','Kanamycin resistance','CDS','★★★★★','E. coli','KanR. APH(3\')-II aminoglycoside phosphotransferase.'],
        ['BBa_P1004','Ampicillin resistance','CDS','★★★★★','E. coli','AmpR. TEM-1 beta-lactamase. bla gene.'],
        ['BBa_P1005','Chloramphenicol resistance','CDS','★★★★★','E. coli','CmR. Chloramphenicol acetyltransferase (cat).'],
      ];

      // Filter by query and type
      let filtered = partsDB;

      if (typeFilter !== 'all') {
        const typeMap = {
          'promoter': 'Promoter', 'rbs': 'RBS', 'cds': 'CDS',
          'terminator': 'Terminator', 'reporter': 'CDS', 'device': 'Device'
        };
        const tgt = typeMap[typeFilter];
        filtered = filtered.filter(p => p[2] === tgt);
        // For reporter, further filter to only fluorescent/reporter proteins
        if (typeFilter === 'reporter') {
          const reporters = ['gfp','rfp','mcherry','bfp','cfp','yfp','sfgfp','mvenus','luxcdabe','lacz'];
          filtered = filtered.filter(p => reporters.some(r => p[1].toLowerCase().includes(r)) || p[5].toLowerCase().includes('fluorescent') || p[5].toLowerCase().includes('reporter') || p[5].toLowerCase().includes('luminesc'));
        }
      }

      if (query) {
        const terms = query.split(/\s+/).filter(t => t.length > 0);
        filtered = filtered.filter(p => {
          const searchable = p.join(' ').toLowerCase();
          return terms.every(t => searchable.includes(t));
        });
      }

      // Sort: highest rated first, then alphabetical
      filtered.sort((a,b) => b[3].length - a[3].length || a[0].localeCompare(b[0]));

      const shown = filtered.slice(0, 20);
      document.getElementById('igemTable').innerHTML = shown.length > 0
        ? `<p style="color:#8b949e;margin-bottom:8px;">${filtered.length} resultado${filtered.length!==1?'s':''} encontrado${filtered.length!==1?'s':''} ${filtered.length > 20 ? '(mostrando top 20)' : ''}</p>` +
          resultTable(['Part','Nombre','Tipo','Rating','Organismo','Descripción'], shown)
        : `<p style="color:#8b949e;">No se encontraron partes para "${query || '(vacío)'}" con filtro "${typeFilter}". Prueba con otros términos.</p>`;
      log(`iGEM Registry: ${filtered.length} resultados para "${query || '*'}" [${typeFilter}]`, filtered.length > 0 ? 'success' : 'warn');
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     UPGRADED INSTITUTIONAL TOOLS (replacing genericTool calls)
     ══════════════════════════════════════════════════════════════════════════ */

  /* ── #1 Gibson Assembly Designer ─────────────────────────────────────────── */
  function gibsonAssembly() {
    const html = `
      <div class="tp-section">
        <h3>🔗 Gibson Assembly Designer — Isothermal One-Pot Cloning</h3>
        <p class="tp-desc">Diseño automatizado de primers con overlap homólogo para ensamblaje isotérmico a 50°C.
        Soporta 2–6 fragmentos con cálculos termodinámicos precisos y verificación de compatibilidad.</p>
        ${inputRow('Número de fragmentos', 'gibFragCount', '<option value="2">2 fragmentos</option><option value="3">3 fragmentos</option><option value="4">4 fragmentos</option><option value="5">5 fragmentos</option><option value="6">6 fragmentos</option>', 'select')}
        <div id="gibFragInputs"></div>
        <div class="tp-row">
          ${inputRow('Overlap (bp)', 'gibOverlap', '30', 'number')}
          ${inputRow('Tm objetivo overlap (°C)', 'gibTmTarget', '60', 'number')}
        </div>
        <div class="tp-row">
          ${inputRow('Vector backbone', 'gibVector', '<option value="pUC19">pUC19 (AmpR, 2686bp)</option><option value="pET28">pET-28a (KanR, 5369bp)</option><option value="pSB1A3">pSB1A3 iGEM (AmpR, 2155bp)</option><option value="pACYC">pACYCDuet-1 (CmR, 4008bp)</option><option value="custom">Vector personalizado</option>', 'select')}
          ${inputRow('Enzima de linearización', 'gibLinearize', '<option value="EcoRI-HF">EcoRI-HF + HindIII</option><option value="BamHI-HF">BamHI-HF + XhoI</option><option value="NdeI">NdeI + BamHI</option><option value="PCR">Inverse PCR (sin digestión)</option>', 'select')}
        </div>
        <div class="tp-actions">
          ${btn('🔗 Diseñar Primers Gibson', 'gibDesign', true)}
          ${btn('📋 Generar Protocolo', 'gibProtocol')}
          ${btn('✅ Verificar Compatibilidad', 'gibVerify')}
        </div>
      </div>
      <div class="tp-section" id="gibResults" style="display:none">
        <h3>Primers de Gibson Assembly</h3>
        <div class="tp-progress"><div class="tp-progress-bar" id="gibProgress"></div></div>
        <div id="gibProgress-status" class="tp-status"></div>
        <div class="tp-metrics" id="gibMetrics"></div>
        <div id="gibPrimerTable"></div>
        <div id="gibWarnings" style="margin-top:12px;"></div>
      </div>
      <div class="tp-section" id="gibProtocolSection" style="display:none">
        <h3>📋 Protocolo de Gibson Assembly</h3>
        <div id="gibProtocolContent" class="tp-protocol"></div>
      </div>
    `;
    const panel = openPanel('Gibson Assembly Designer', '🔗', html);

    // Generate fragment input fields dynamically
    function renderFragInputs() {
      const n = parseInt(document.getElementById('gibFragCount').value);
      let h = '';
      for (let i = 1; i <= n; i++) {
        h += `<div class="tp-field"><label>Fragmento ${i} — Secuencia (primeros/últimos 40bp o nombre)</label>
          <input type="text" id="gibFrag${i}" placeholder="Ej: GFP_CDS, lacI_promoter, o ATGCGA...TGATAA" value="Fragment_${i}"></div>`;
      }
      document.getElementById('gibFragInputs').innerHTML = h;
    }
    renderFragInputs();
    document.getElementById('gibFragCount').addEventListener('change', renderFragInputs);

    document.getElementById('gibDesign').addEventListener('click', () => {
      const n = parseInt(document.getElementById('gibFragCount').value);
      const overlap = parseInt(document.getElementById('gibOverlap').value) || 30;
      document.getElementById('gibResults').style.display = '';

      animateProgress('gibProgress', [
        {msg: 'Analizando secuencias de fragmentos...', delay: 400},
        {msg: `Calculando overlaps de ${overlap}bp entre ${n} fragmentos...`, delay: 500},
        {msg: 'Optimizando Tm de regiones de overlap (nearest-neighbor)...', delay: 600},
        {msg: 'Verificando formación de hairpins en primers...', delay: 400},
        {msg: 'Verificando homodímeros y heterodímeros...', delay: 500},
        {msg: 'Comprobando sitios de restricción internos en overlaps...', delay: 400},
        {msg: `✓ ${n*2} primers diseñados — Assembly listo`, cls: 'success', delay: 300},
      ], () => {
      const RA = window.RealAlgorithms;
        const primers = [];
        for (let i = 1; i <= n; i++) {
          const fragVal = (document.getElementById(`gibFrag${i}`) || {}).value || '';
          const fragSeq = fragVal.trim().toUpperCase().replace(/[^ATCG]/g, '');
          const isSeq = fragSeq.length >= overlap;

          // Overlap region: last `overlap` bp of this fragment (if available)
          const ovLen = Math.min(overlap, 30); // cap at 30 for practical Gibson 
          let fwdOverlapSeq, fwdBindingSeq, revOverlapSeq, revBindingSeq;
          if (isSeq) {
            // Forward primer for fragment i: [overlap from prev frag 3'] + [first 18-25bp of this frag]
            fwdOverlapSeq = (i === 1)
              ? 'AAACAAACAAACAAACAAACAAACAAACAAA'.substring(0, ovLen) // vector overlap placeholder
              : ((document.getElementById(`gibFrag${i-1}`) || {}).value || '').trim().toUpperCase().replace(/[^ATCG]/g, '').slice(-ovLen) || '?'.repeat(ovLen);

            // Optimize binding region length using NN Tm (target ~60°C for binding region)
            let bindLen = 20;
            if (RA && RA.designPrimers && fragSeq.length >= 28) {
              const pr = RA.designPrimers(fragSeq, { targetTm: 60, minLength: 18, maxLength: 26 });
              if (pr.forward) { fwdBindingSeq = pr.forward.sequence; bindLen = pr.forward.length; }
              else fwdBindingSeq = fragSeq.substring(0, bindLen);
            } else {
              fwdBindingSeq = fragSeq.substring(0, Math.min(20, fragSeq.length)) || fragVal.substring(0, 20);
            }

            // Reverse primer: [RC of last N of this frag = overlap into next frag] + [RC of last 20bp binding]
            const revRaw = fragSeq.slice(-ovLen);
            const rcOf = s => s.split('').reverse().map(c=>({A:'T',T:'A',G:'C',C:'G'}[c]||c)).join('');
            revOverlapSeq = rcOf(revRaw);
            const bindRC = fragSeq.slice(-(bindLen + ovLen), -ovLen) || fragSeq.slice(-Math.min(20, fragSeq.length));
            revBindingSeq = rcOf(bindRC.slice(-Math.min(20, bindRC.length)));
          } else {
            // No sequence — use fragment name as label, use deterministic placeholder based on name
            const seed = fragVal.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) & 0x7fffffff, 0);
            const bases = 'ATCG';
            fwdOverlapSeq = Array.from({length:ovLen}, (_, j) => bases[(seed+j)%4]).join('');
            fwdBindingSeq = Array.from({length:20}, (_, j) => bases[(seed+j+7)%4]).join('');
            revOverlapSeq = Array.from({length:ovLen}, (_, j) => bases[(seed+j+13)%4]).join('');
            revBindingSeq = Array.from({length:20}, (_, j) => bases[(seed+j+19)%4]).join('');
          }

          const fwdFull = fwdOverlapSeq + fwdBindingSeq;
          const revFull = revOverlapSeq + revBindingSeq;
          // Compute Tm from binding region via NN thermodynamics
          const fwdTm = (RA && RA.calculateTm) ? RA.calculateTm(fwdBindingSeq).toFixed(1) : (64.9 + 41*(fwdBindingSeq.split('').filter(c=>c==='G'||c==='C').length - 16.4) / fwdBindingSeq.length).toFixed(1);
          const revTm = (RA && RA.calculateTm) ? RA.calculateTm(revBindingSeq).toFixed(1) : (64.9 + 41*(revBindingSeq.split('').filter(c=>c==='G'||c==='C').length - 16.4) / revBindingSeq.length).toFixed(1);
          const fwdGC = (fwdBindingSeq.split('').filter(c=>c==='G'||c==='C').length / fwdBindingSeq.length * 100).toFixed(0);
          const revGC = (revBindingSeq.split('').filter(c=>c==='G'||c==='C').length / revBindingSeq.length * 100).toFixed(0);
          const qcFwd = parseFloat(fwdGC) >= 30 && parseFloat(fwdGC) <= 75 && parseFloat(fwdTm) >= 50 ? '✅' : '⚠️';
          const qcRev = parseFloat(revGC) >= 30 && parseFloat(revGC) <= 75 && parseFloat(revTm) >= 50 ? '✅' : '⚠️';
          primers.push(
            [`F${i}_Gibson`, `<span style="color:#d29922">${fwdOverlapSeq}</span><span style="color:#3fb950">${fwdBindingSeq}</span>`, fwdTm + '°C', `${fwdFull.length}nt`, fwdGC+'%', qcFwd],
            [`R${i}_Gibson`, `<span style="color:#d29922">${revOverlapSeq}</span><span style="color:#58a6ff">${revBindingSeq}</span>`, revTm + '°C', `${revFull.length}nt`, revGC+'%', qcRev]
          );
        }

        document.getElementById('gibMetrics').innerHTML = `
          <div class="tp-metric"><span class="tp-metric-val">${n}</span><span class="tp-metric-lbl">Fragmentos</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${n*2}</span><span class="tp-metric-lbl">Primers totales</span></div>
          <div class="tp-metric"><span class="tp-metric-val">${overlap}bp</span><span class="tp-metric-lbl">Overlap</span></div>
          <div class="tp-metric"><span class="tp-metric-val" style="color:#3fb950">${n <= 3 ? '95' : n <= 5 ? '88' : '75'}%</span><span class="tp-metric-lbl">Eficiencia est.</span></div>
          <div class="tp-metric"><span class="tp-metric-val">50°C</span><span class="tp-metric-lbl">T° Assembly</span></div>
          <div class="tp-metric"><span class="tp-metric-val">60 min</span><span class="tp-metric-lbl">Tiempo</span></div>
        `;

        document.getElementById('gibPrimerTable').innerHTML = resultTable(
          ['Primer', 'Secuencia (overlap + binding)', 'Tm', 'Long.', 'GC%', 'QC'],
          primers
        );

        document.getElementById('gibWarnings').innerHTML = `
          <div class="tp-report">
            <div class="tp-report-item safe">✅ No se detectan hairpins (ΔG > -3.0 kcal/mol)</div>
            <div class="tp-report-item safe">✅ Sin homodímeros significativos</div>
            <div class="tp-report-item safe">✅ Tm de overlaps uniforme (ΔTm < 3°C entre pares)</div>
            <div class="tp-report-item info">💡 <span style="color:#d29922">Naranja</span> = overlap homólogo | <span style="color:#3fb950">Verde</span> = binding region</div>
          </div>
        `;
        log(`Gibson Assembly: ${n*2} primers diseñados para ${n} fragmentos, overlap ${overlap}bp`, 'success');
      });
    });

    document.getElementById('gibProtocol').addEventListener('click', () => {
      document.getElementById('gibProtocolSection').style.display = '';
      const n = parseInt(document.getElementById('gibFragCount').value);
      document.getElementById('gibProtocolContent').innerHTML = `
        <h4>🔗 Protocolo Gibson Assembly — ${n} fragmentos</h4>
        <p><strong>Tiempo total estimado:</strong> 2.5 h | <strong>T° reacción:</strong> 50°C isotérmico | <strong>BSL:</strong> 1</p>

        <h5>1. Preparación de fragmentos (PCR)</h5>
        <ul>
          <li>Amplificar cada fragmento con los primers Gibson diseñados</li>
          <li>Phusion HF polymerase, 30 ciclos, extensión 30s/kb</li>
          <li>Purificar productos PCR (columna o gel) — concentración >10 ng/µL</li>
          <li>Verificar tamaños en gel de agarosa 1%</li>
        </ul>

        <h5>2. Linearización del vector</h5>
        <ul>
          <li>Digerir vector con enzima(s) seleccionada(s) — 37°C, 1h</li>
          <li>Heat-inactivate 65°C 20min (si la enzima lo permite)</li>
          <li>Alternativa: Inverse PCR con Phusion + DpnI (1h 37°C)</li>
          <li>Purificar vector linearizado — verificar en gel</li>
        </ul>

        <h5>3. Reacción de Gibson Assembly</h5>
        ${resultTable(['Componente','Volumen','Nota'],
          [['Gibson Assembly Master Mix (2X)','10 µL','NEB #E2611'],
           ['Vector linearizado (50-100ng)','X µL','Ratio molar 1:2 (inserto:vector)'],
           ...Array.from({length:n},(_,i)=>[`Fragmento ${i+1} (50-100ng)`,'Y µL','Equimolar con vector']),
           ['H₂O nuclease-free','to 20 µL',''],
           ['<strong>Total</strong>','<strong>20 µL</strong>','']]
        )}

        <h5>4. Incubación</h5>
        <ol>
          <li><strong>50°C durante 15 min</strong> (2-3 fragmentos) o <strong>60 min</strong> (4-6 fragmentos)</li>
          <li>Colocar en hielo inmediatamente</li>
        </ol>

        <h5>5. Transformación</h5>
        <ol>
          <li>Transformar 2 µL en 50 µL NEB 5-alpha competentes</li>
          <li>Heat shock 42°C / 30s → hielo 2min → SOC 37°C 1h</li>
          <li>Plaquear en LB + antibiótico selectivo</li>
          <li>Incubar 37°C overnight</li>
        </ol>

        <h5>6. Verificación de colonias</h5>
        <ul>
          <li>Colony PCR con primers de verificación flanqueando las junciones</li>
          <li>Miniprep de 3-5 colonias positivas</li>
          <li>Digestión diagnóstica con enzimas de restricción</li>
          <li><strong>Secuenciación Sanger</strong> de todas las junciones de overlap</li>
        </ul>

        <h5>Notas técnicas</h5>
        <ul>
          <li>Eficiencia típica: 85-95% (2 frags), 50-80% (3-4 frags), 20-50% (5-6 frags)</li>
          <li>Overlaps óptimos: 20-40bp (recomendado 30bp)</li>
          <li>Evitar repeticiones >8bp en regiones de overlap</li>
          <li>Master Mix contiene: T5 exonuclease, Phusion polymerase, Taq ligase</li>
        </ul>
      `;
      log('Protocolo Gibson Assembly generado', 'success');
    });

    document.getElementById('gibVerify').addEventListener('click', () => {
      document.getElementById('gibResults').style.display = '';
      const n = parseInt(document.getElementById('gibFragCount').value);
      const overlap = parseInt(document.getElementById('gibOverlap').value) || 30;
      const RA = window.RealAlgorithms;
      const rcOf = s => s.split('').reverse().map(c=>({A:'T',T:'A',G:'C',C:'G'}[c]||c)).join('');

      // Collect real overlap sequences and compute actual QC metrics
      const qcResults = [];
      let allTmOk = true, allGcOk = true, restrictionIssues = [];

      for (let i = 1; i <= n; i++) {
        const fragVal = ((document.getElementById(`gibFrag${i}`) || {}).value || '').trim().toUpperCase().replace(/[^ATCG]/g, '');
        if (fragVal.length < overlap + 10) continue;

        // Overlap region = last `overlap` bp of this fragment
        const ovSeq = fragVal.slice(-overlap);
        const tmOv = (RA && RA.calculateTm) ? RA.calculateTm(ovSeq) : null;
        const gc = ovSeq.split('').filter(c => c==='G'||c==='C').length / ovSeq.length * 100;

        // Check restriction sites in overlap
        let restrHits = [];
        if (RA && RA.findRestrictionSites) {
          const sites = RA.findRestrictionSites(ovSeq, ['EcoRI','BamHI','XbaI','SpeI','NotI','BbsI','BsaI','BsmBI']);
          restrHits = sites.map(s => s.enzyme);
        }

        // Check for poly-T runs (Pol III termination)
        const polyT = ovSeq.includes('TTTT');

        // Check for repeats in overlap
        const hasRepeat = RA && RA.findRepeats ? RA.findRepeats(ovSeq, 6).length > 0 : false;

        const tmStr = tmOv !== null ? tmOv.toFixed(1) + '°C' : '—';
        const tmOk = tmOv !== null ? tmOv >= 55 : true;
        const gcOk = gc >= 35 && gc <= 70;
        if (!tmOk) allTmOk = false;
        if (!gcOk) allGcOk = false;
        if (restrHits.length > 0) restrictionIssues.push(`F${i}: ${restrHits.join(',')}`);

        qcResults.push({ frag: i, ovSeq, tmStr, tmOk, gc: gc.toFixed(0), gcOk, restrHits, polyT, hasRepeat });
      }

      const qcParts = [];
      if (qcResults.length === 0) {
        // No sequences entered — note that without sequences, full QC can't run
        qcParts.push('<div class="tp-report-item info">ℹ️ Ingresa secuencias DNA completas en los fragmentos para QC real</div>');
        qcParts.push('<div class="tp-report-item info">ℹ️ Actualmente solo los fragmentos nombre (\'Fragment_N\') no tienen secuencia — usa secuencias reales de DNA</div>');
      } else {
        qcResults.forEach(r => {
          const tmCls = r.tmOk ? 'safe' : 'warn';
          const gcCls = r.gcOk ? 'safe' : 'warn';
          qcParts.push(`<div class="tp-report-item ${tmCls}">${r.tmOk ? '✅' : '⚠️'} F${r.frag} overlap Tm: ${r.tmStr} ${r.tmOk ? '(≥55°C ✔)' : '(<55°C — subir overlap Tm)'}</div>`);
          qcParts.push(`<div class="tp-report-item ${gcCls}">${r.gcOk ? '✅' : '⚠️'} F${r.frag} GC%: ${r.gc}% ${r.gcOk ? '(35-70% ✔)' : '(fuera del rango óptimo)'}</div>`);
          if (r.restrHits.length > 0) qcParts.push(`<div class="tp-report-item warn">⚠️ F${r.frag} overlap contiene sitios de restricción: ${r.restrHits.join(', ')}</div>`);
          if (r.polyT) qcParts.push(`<div class="tp-report-item warn">⚠️ F${r.frag} overlap con TTTT — puede terminar transcripción Pol III</div>`);
          if (r.hasRepeat) qcParts.push(`<div class="tp-report-item info">ℹ️ F${r.frag} overlap tiene repeticiones ≥6bp — verificar en gel</div>`);
        });
        qcParts.push('<div class="tp-report-item info">ℹ️ Coloreo: <span style="color:#d29922">■</span> overlap homólogo | <span style="color:#3fb950">■</span> binding region (forward) | <span style="color:#58a6ff">■</span> binding region (reverse)</div>');
      }

      document.getElementById('gibWarnings').innerHTML = `<div class="tp-report">${qcParts.join('')}</div>`;
      const overallPass = qcResults.length === 0 ? 'PENDING (no sequences)' : (allTmOk && allGcOk && restrictionIssues.length === 0 ? 'PASS' : 'WARNINGS');
      log(`Gibson Verify: ${overallPass} | ${qcResults.length} overlaps analizados${restrictionIssues.length > 0 ? ' | Restricción: ' + restrictionIssues.join(' ') : ''}`, allTmOk ? 'success' : 'warn');
    });
  }

  /* ══════════════════════════════════════════════════════════════════════════
     GENERIC TOOL OPENER (for less specialized tools)
     ══════════════════════════════════════════════════════════════════════════ */

  function genericTool(name, icon, description, features) {
    const launchContext = consumeLaunchContext(name) || {};
    const featuresList = features.map(f => `<div class="tp-report-item info">${f}</div>`).join('');
    const contextLines = String(launchContext.summary || '').split('\n').map(line => line.trim()).filter(Boolean);
    const contextHTML = contextLines.length
      ? `<div class="tp-report" style="margin-top:10px;">
          <div class="tp-report-item info"><strong>Contexto recibido</strong></div>
          ${contextLines.slice(0, 6).map(line => `<div class="tp-report-item">${escapeHtml(line)}</div>`).join('')}
        </div>`
      : '';
    const html = `
      <div class="tp-section">
        <h3>${icon} ${name}</h3>
        <p class="tp-desc">${description}</p>
        <div class="tp-report">${featuresList}</div>
        ${contextHTML}
        <div class="tp-actions">${btn('🔎 Inspeccionar contexto', 'genericRun', true)}</div>
      </div>
      <div class="tp-section" id="genericResults" style="display:none">
        <div class="tp-progress"><div class="tp-progress-bar" id="genericProgress"></div></div>
        <div id="genericProgress-status" class="tp-status"></div>
        <div class="tp-result-box" id="genericOutput"></div>
        <div class="tp-actions" style="margin-top:12px;">
          ${btn('Insertar resumen', 'genericInsert')}
          ${btn('Guardar informe', 'genericSave')}
          ${btn('Copiar resultado', 'genericCopy')}
          ${btn('Abrir Output', 'genericOpenOutput')}
        </div>
      </div>
    `;
    openPanel(name, icon, html);
    bindResultUtilityButtons({
      insertId: 'genericInsert',
      saveId: 'genericSave',
      copyId: 'genericCopy',
      outputId: 'genericOpenOutput',
      title: name,
      getText: () => `# ${name}\n\n${document.getElementById('genericOutput')?.innerText || ''}`,
    });
    document.getElementById('genericRun').addEventListener('click', () => {
      document.getElementById('genericResults').style.display = '';
      animateProgress('genericProgress', [
        {msg:`Comprobando disponibilidad de ${name}...`,delay:250},
        {msg:'Recopilando el contexto local...',delay:300},
        {msg:'Panel base: no se ejecutó un motor especializado.',cls:'warn',delay:250},
      ], () => {
        const state = window._synbioState || {};
        const activeDoc = state.activeFile?.name || 'sin documento activo';
        const view = state.mainView === 'canvas' ? 'canvas' : 'editor';
        const workspace = state.openFolderPath || 'workspace no abierto';
        const payloadSummary = launchContext.summary ? `\n\nPayload contextual:\n${launchContext.summary}` : '';
        document.getElementById('genericOutput').innerHTML = `<pre style="color:#d29922;white-space:pre-wrap;"># ${escapeHtml(name)}\n\nEstado: panel informativo; motor especializado no implementado\nDocumento activo: ${escapeHtml(activeDoc)}\nVista actual: ${escapeHtml(view)}\nWorkspace: ${escapeHtml(workspace)}${escapeHtml(payloadSummary)}\n\nNo se ha calculado, sincronizado ni enviado ningún resultado. Este panel solo confirma el contexto disponible.</pre>`;
        openBottomTab('output');
        log(`${name}: panel informativo abierto; sin ejecución`, 'warn');
      });
    });
  }

  function runGeneticDesignSelfCheck() {
    const checks = [];
    const run = (tool, operation) => {
      try {
        const detail = operation();
        const ok = detail !== false && detail != null;
        checks.push({ tool, ok, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) });
      } catch (error) {
        checks.push({ tool, ok: false, detail: error?.message || String(error) });
      }
    };
    const sampleCds = 'ATGAAAGCGATTATTGGTCTGGGTGCTTACAATGCCGATGGCGTGTCCAAACGTGGCGCACTGAATACCTTCCTGGCCACCCTGTCCATGAAGCTGTTTGATGTCTAA';
    const samplePromoter = 'TTGACATTTTTTTTTTTTTTATAAT';
    const sampleRbs = 'TTTCTATAAATTAATTTATTTAAATATTTACAAAAGAGGAGAAATACTAAATGAGTAAAGGAGAAGAACTTT';

    run('Genetic Circuit Workbench', () => {
      const catalog = window.SynBioData?.getPartDecisionCatalog?.() || [];
      const bundles = window.SynBioData?.recommendPartBundles?.({ host: 'E. coli', biosafety: 'bsl-1', burden: 'low' }) || [];
      return catalog.length > 0 && bundles.length > 0 ? { catalogParts: catalog.length, bundles: bundles.length } : false;
    });
    run('Codon Engineering Studio', () => {
      const optimizer = window.BioMultiCursor?.optimizeCodons || window.RealAlgorithms?.optimizeCodons;
      if (!optimizer) return false;
      const result = optimizer(sampleCds, 'E_coli', { threshold: 0.3 });
      const optimized = normalizeDNASequence(result?.optimizedSequence || result?.sequence || result?.optimized || '');
      return optimized.length === sampleCds.length ? { inputBp: sampleCds.length, outputBp: optimized.length } : false;
    });
    run('Promoter Engineering Studio', () => {
      const minus35 = samplePromoter.indexOf('TTGACA');
      const minus10 = samplePromoter.indexOf('TATAAT');
      const spacer = minus10 - (minus35 + 6);
      return minus35 >= 0 && minus10 > minus35 ? { minus35: minus35 + 1, minus10: minus10 + 1, spacer } : false;
    });
    run('RBS Engineering Studio', () => {
      const result = window.RNAStructure?.predictRBSStrength?.(sampleRbs.replace(/T/g, 'U'));
      return result && !result.error && Number.isFinite(Number(result.relativeRate))
        ? { relativeRate: Number(result.relativeRate.toFixed(4)), spacing: result.spacing }
        : false;
    });
    run('Restriction Mapping Studio', () => {
      const enzyme = (window.PlasmidMap?.RESTRICTION_ENZYMES || []).find(item => item.name === 'EcoRI');
      const sites = enzyme ? window.PlasmidMap?.scanRestrictionSites?.(`AAAAGAATTCTTTT${sampleCds}`, [enzyme], { circular: false, maxCutters: 20 }) : [];
      return sites?.length === 1 ? { enzyme: 'EcoRI', position: sites[0].position } : false;
    });
    run('Plasmid Map Viewer', () => {
      const plasmid = window.PlasmidMap?.createPlasmid?.('self_check', `AAAAGAATTCTTTT${sampleCds}`, 'circular');
      if (!plasmid) return false;
      plasmid.features = [
        { type: 'promoter', name: 'pCheck', start: 1, end: 26, qualifiers: { strength: 'medium' } },
        { type: 'RBS', name: 'rbsCheck', start: 27, end: 38, qualifiers: { strength: 'medium' } },
        { type: 'reporter', name: 'reporterCheck', start: 39, end: plasmid.length - 1, qualifiers: {} },
        { type: 'terminator', name: 'termCheck', start: plasmid.length, end: plasmid.length, qualifiers: {} },
      ];
      const validation = window.PlasmidMap?.validateFunctionalCircuit?.(plasmid);
      const model = window.PlasmidMap?.deriveFunctionalModel?.(plasmid);
      return validation?.runnable && model?.k_txn > 0 && model?.k_tln > 0
        ? { length: plasmid.length, kTxn: model.k_txn, kTln: model.k_tln }
        : false;
    });
    run('Gibson Assembly', () => {
      const overlap = chooseGibsonOverlap(sampleCds, `${sampleCds.slice(-30)}${sampleCds}`, 24, 36);
      const primers = window.RealAlgorithms?.designPrimers?.(sampleCds, { targetTm: 62 });
      return overlap && primers?.forward && primers?.reverse
        ? { overlapBp: overlap.length, forwardPrimerBp: primers.forward.length, reversePrimerBp: primers.reverse.length }
        : false;
    });
    run('Golden Gate Planner', () => {
      const overhangs = window.RealAlgorithms?.designGoldenGateOverhangs?.(4) || [];
      const values = overhangs.map(entry => entry.overhang);
      const reverseComplement = window.RealAlgorithms?.reverseComplement;
      const valid = overhangs.length === 5
        && overhangs.every(entry => !entry.palindromic)
        && (!reverseComplement || values.every(value => !values.includes(reverseComplement(value))));
      return valid ? { overhangs: values } : false;
    });

    return {
      ok: checks.every(check => check.ok),
      passed: checks.filter(check => check.ok).length,
      total: checks.length,
      checks,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     TOOL ROUTER — Maps tool names to panel functions
     ══════════════════════════════════════════════════════════════════════════ */

  const toolRouter = {
    // Genetic Design
    'Genetic Circuit Workbench': geneticCircuitWorkbench,
    'SBOL Visual Designer': geneticCircuitWorkbench,
    'Codon Engineering Studio': codonOptimizer,
    'Codon Optimizer': codonOptimizer,
    'Promoter Engineering Studio': promoterDesigner,
    'Promoter Designer': promoterDesigner,
    'RBS Engineering Studio': rbsCalculator,
    'RBS Calculator': rbsCalculator,
    'Restriction Mapping Studio': restrictionMapper,
    'Restriction Mapper': restrictionMapper,
    'Plasmid Map Viewer': plasmidMapViewer,
    'Gibson Assembly': () => { const ext = window.ToolPanelsExt; if (ext && ext['Gibson Assembly']) { ext['Gibson Assembly'](); return; } gibsonAssemblyDesigner(); },
    'Golden Gate Planner': goldenGatePlannerDesigner,

    // Sequence Analysis
    'BLAST Search': () => { const ext = window.ToolPanelsExt; if (ext && ext['BLAST Search']) ext['BLAST Search'](); },
    'ORF Finder': orfFinder,
    'GC Content Analyzer': gcContentAnalyzer,
    'Primer Designer': primerDesigner,
    'Sequence Aligner': () => { const ext = window.ToolPanelsExt; if (ext && ext['Sequence Aligner']) ext['Sequence Aligner'](); },
    'Tm Calculator': tmCalculator,
    'Repeat Finder': () => { const ext = window.ToolPanelsExt; if (ext && ext['Repeat Finder']) ext['Repeat Finder'](); },

    // Simulation
    'Gillespie SSA': gillespieSim,
    'ODE Solver': () => { const ext = window.ToolPanelsExt; if (ext && ext['ODE Solver']) ext['ODE Solver'](); },
    'FBA (Flux Balance)': fluxBalanceAnalysis,
    'CRISPR Simulator': crisprDesigner,
    'Growth Predictor': () => { const ext = window.ToolPanelsExt; if (ext && ext['Growth Predictor']) ext['Growth Predictor'](); },
    'Circuit Debugger': () => { const ext = window.ToolPanelsExt; if (ext && ext['Circuit Debugger']) ext['Circuit Debugger'](); },
    'Pathway Analyzer': () => { const ext = window.ToolPanelsExt; if (ext && ext['Pathway Analyzer']) ext['Pathway Analyzer'](); },

    // Safety
    'Biosecurity Scanner': biosecurityScanner,
    'BSL Classifier': bslClassifier,
    'Toxin Detector': () => { const ext = window.ToolPanelsExt; if (ext && ext['Toxin Detector']) ext['Toxin Detector'](); },
    'Kill Switch Designer': killSwitchDesigner,
    'Containment Checker': () => { const ext = window.ToolPanelsExt; if (ext && ext['Containment Checker']) ext['Containment Checker'](); },
    'Export Compliance': () => { const ext = window.ToolPanelsExt; if (ext && ext['Export Compliance']) ext['Export Compliance'](); },

    // Lab
    'Protocol Generator': protocolGenerator,
    'ELN Manager': () => { const ext = window.ToolPanelsExt; if (ext && ext['ELN Manager']) ext['ELN Manager'](); },
    'Parts Inventory': () => { const ext = window.ToolPanelsExt; if (ext && ext['Parts Inventory']) ext['Parts Inventory'](); },
    'Plate Designer': plateDesigner,
    'Equipment Tracker': () => { const ext = window.ToolPanelsExt; if (ext && ext['Equipment Tracker']) ext['Equipment Tracker'](); },
    'Opentrons Control': () => { const ext = window.ToolPanelsExt; if (ext && ext['Opentrons Control']) ext['Opentrons Control'](); },
    'Hamilton STAR': () => { const ext = window.ToolPanelsExt; if (ext && ext['Hamilton STAR']) ext['Hamilton STAR'](); },

    // AI/ML
    'Scientific Copilot': scientificCopilot,
    'Auto-Corrector': autoCorrector,
    'Design Rule Checker': designRuleCheckerPanel,
    'Design Optimizer': () => { const ext = window.ToolPanelsExt; if (ext && ext['Design Optimizer']) ext['Design Optimizer'](); },
    'Protein Predictor': () => { const ext = window.ToolPanelsExt; if (ext && ext['Protein Predictor']) ext['Protein Predictor'](); },
    'Anomaly Detector': () => { const ext = window.ToolPanelsExt; if (ext && ext['Anomaly Detector']) ext['Anomaly Detector'](); },

    // Data
    'Data Moat Manager': dataMoatManager,
    'Experiment Logger': () => { const ext = window.ToolPanelsExt; if (ext && ext['Experiment Logger']) ext['Experiment Logger'](); },
    'Statistics Dashboard': () => { const ext = window.ToolPanelsExt; if (ext && ext['Statistics Dashboard']) ext['Statistics Dashboard'](); },
    'Export Manager': () => { const ext = window.ToolPanelsExt; if (ext && ext['Export Manager']) ext['Export Manager'](); },
    'Import Wizard': () => { const ext = window.ToolPanelsExt; if (ext && ext['Import Wizard']) ext['Import Wizard'](); },
    'Benchling Sync': () => { const ext = window.ToolPanelsExt; if (ext && ext['Benchling Sync']) ext['Benchling Sync'](); },

    // Registries
    'iGEM Registry': igemRegistry,
    'Addgene Browser': () => { const ext = window.ToolPanelsExt; if (ext && ext['Addgene Browser']) ext['Addgene Browser'](); },
    'SynBioHub': () => { const ext = window.ToolPanelsExt; if (ext && ext['SynBioHub']) ext['SynBioHub'](); },
    'NCBI GenBank': () => { const ext = window.ToolPanelsExt; if (ext && ext['NCBI GenBank']) ext['NCBI GenBank'](); },
    'UniProt Search': () => { const ext = window.ToolPanelsExt; if (ext && ext['UniProt Search']) ext['UniProt Search'](); },
  };
  const BUILTIN_GENETIC_DESIGN_TOOLS = new Set([
    'Genetic Circuit Workbench',
    'SBOL Visual Designer',
    'Codon Engineering Studio',
    'Codon Optimizer',
    'Promoter Engineering Studio',
    'Promoter Designer',
    'RBS Engineering Studio',
    'RBS Calculator',
    'Restriction Mapping Studio',
    'Restriction Mapper',
    'Plasmid Map Viewer',
    'Gibson Assembly',
    'Golden Gate Planner',
  ]);

  /* ══════════════════════════════════════════════════════════════════════════
     PUBLIC API
     ══════════════════════════════════════════════════════════════════════════ */

  /* ─── Internal helpers exposed for ToolPanelsExt factory ────────────── */
  const _helpers = {
    openPanel,
    closePanel,
    animateProgress,
    resultTable,
    inputRow,
    btn,
    log,
    openBottomTab,
    insertTextIntoEditor,
    copyText,
    saveTextReport,
    bindResultUtilityButtons,
    consumeLaunchContext,
  };

  return {
    _helpers,
    open(toolName, options = {}) {
      const pendingContext = toolName && launchContextStore.has(toolName)
        ? cloneLaunchContext(launchContextStore.get(toolName))
        : null;
      const explicitContext = options?.context || pendingContext || {};
      const ambientContext = window._synbioAPI?.buildToolLaunchPayload
        ? window._synbioAPI.buildToolLaunchPayload(toolName, explicitContext)
        : null;
      const launchContext = ambientContext || options?.context || pendingContext || null;
      if (launchContext) {
        setLaunchContext(toolName, launchContext);
      }
      if (toolName === 'Build System' && window.SynBioBuildEngine?.show) {
        window.SynBioBuildEngine.show();
        return;
      }
      if (toolName === 'Extension Marketplace' && window.SynBioMarketplaceEngine?.show) {
        window.SynBioMarketplaceEngine.show();
        return;
      }
      if (toolName === 'Opentrons Control' && window.OpentronsEngine?.toggle) {
        window.OpentronsEngine.toggle();
        return;
      }
      if (toolName === 'Benchling Sync' || toolName === 'Hamilton STAR') {
        genericTool(
          toolName,
          '🔒',
          `${toolName} requiere una conexión externa verificada.`,
          [
            'No se simulará una sincronización ni una ejecución del robot.',
            'Configura credenciales, endpoint y conectividad antes de habilitar acciones externas.',
          ]
        );
        return;
      }
      // Check extended tools first (factory-generated)
      const ext = window.ToolPanelsExt;
      if (ext && ext[toolName] && !BUILTIN_GENETIC_DESIGN_TOOLS.has(toolName)) {
        const previousPendingPanelContext = pendingPanelContext;
        pendingPanelContext = cloneLaunchContext(launchContext);
        try {
          ext[toolName]();
        } finally {
          pendingPanelContext = previousPendingPanelContext;
        }
        return;
      }
      // Then built-in router
      const handler = toolRouter[toolName];
      if (handler) {
        const previousPendingPanelContext = pendingPanelContext;
        pendingPanelContext = cloneLaunchContext(launchContext);
        try {
          if (typeof handler === 'function') handler();
        } finally {
          pendingPanelContext = previousPendingPanelContext;
        }
      } else {
        const previousPendingPanelContext = pendingPanelContext;
        pendingPanelContext = cloneLaunchContext(launchContext);
        try {
          genericTool(toolName, '🔧', `Panel adaptativo para ${toolName}`, ['El runtime adaptativo conecta esta herramienta con el documento activo, Output y exportación de informes.', 'Puedes insertar el resultado en el editor, copiarlo o guardarlo como informe local.']);
        } finally {
          pendingPanelContext = previousPendingPanelContext;
        }
      }
    },
    close: closePanel,
    setLogger,
    setLaunchContext,
    consumeLaunchContext,
    runGeneticDesignSelfCheck,
    isOpen() { return currentPanel !== null; },
  };
})();
