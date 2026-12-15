/* ============================================================================
   SynBio Studio — Bottom Panel Actions Engine (bottom-panel-actions-engine.js)

   Adds contextual action buttons to the OUTPUT and PROBLEMS tabs.
   Injected into `.bottom-panel-tabs > .bottom-panel-actions` (the header),
   which is NOT overwritten by the reactive renderOutputSummary /
   renderProblemsPane functions, so the buttons survive re-renders.

   OUTPUT   → Filter by severity, Copy all, Save .log, Clear.
   PROBLEMS → Copy report, Export JSON, Jump to first error.
   ============================================================================ */
(function () {
  'use strict';

  const CONFIGS = {
    output: [
      { id: 'filter',   label: 'All',       title: 'Filtrar severidad', handler: cycleOutputFilter },
      { id: 'copy',     label: 'Copy',      title: 'Copiar OUTPUT al portapapeles', handler: copyOutput },
      { id: 'save',     label: 'Save .log', title: 'Guardar OUTPUT como archivo .log', handler: saveOutput },
    ],
    problems: [
      { id: 'copy',   label: 'Copy',       title: 'Copiar diagnósticos al portapapeles', handler: copyProblems },
      { id: 'export', label: 'Export JSON',title: 'Guardar diagnósticos como JSON',      handler: exportProblemsJson },
      { id: 'jump',   label: 'Jump to 1st',title: 'Saltar al primer error',               handler: jumpToFirstProblem },
    ],
  };

  const FILTER_STATES = ['all', 'error', 'warning', 'info'];

  function injectStyles() {
    if (document.getElementById('bottomActionsStyles')) return;
    const style = document.createElement('style');
    style.id = 'bottomActionsStyles';
    style.textContent = `
      .bpa-group { display:flex; gap:4px; align-items:center; margin-right:6px; }
      .bpa-btn {
        background:#21262d; color:#c9d1d9; border:1px solid #30363d; border-radius:5px;
        padding:3px 9px; font-size:11px; font-weight:600; cursor:pointer;
        font-family:'Segoe UI',system-ui,sans-serif; transition:background .15s,border-color .15s;
      }
      .bpa-btn:hover { background:#30363d; border-color:#3d434a; }
      .bpa-btn:disabled { opacity:0.45; cursor:not-allowed; }
      .bpa-btn[data-filter="error"]   { border-color:#532525; color:#f85149; }
      .bpa-btn[data-filter="warning"] { border-color:#5a4317; color:#d29922; }
      .bpa-btn[data-filter="info"]    { border-color:#1f3e5a; color:#79c0ff; }
      #pane-output[data-filter] .output-line { display:none; }
      #pane-output[data-filter="all"] .output-line { display:block; }
      #pane-output[data-filter="error"] .output-line.error { display:block; }
      #pane-output[data-filter="warning"] .output-line.warning { display:block; }
      #pane-output[data-filter="info"] .output-line.info,
      #pane-output[data-filter="info"] .output-line.success { display:block; }
      .bottom-tab { position:relative; }
      .bpa-badge {
        display:inline-block; min-width:16px; height:16px; padding:0 5px; margin-left:6px;
        border-radius:8px; font-size:9px; font-weight:800; line-height:16px; text-align:center;
        vertical-align:middle; letter-spacing:0.02em;
        background:#30363d; color:#c9d1d9; border:1px solid #3d434a;
      }
      .bpa-badge.error    { background:#532525; color:#ff8b80; border-color:#7a3535; }
      .bpa-badge.warning  { background:#5a4317; color:#ffd166; border-color:#8a6a25; }
      .bpa-badge.fresh    { background:#1f3a25; color:#7ee787; border-color:#2a5a35; }
      .bpa-badge.info     { background:#1f3e5a; color:#79c0ff; border-color:#2a5a85; }
      .bottom-tab.has-update::before {
        content:''; position:absolute; top:5px; right:4px; width:6px; height:6px;
        border-radius:50%; background:#3fb950; box-shadow:0 0 4px rgba(63,185,80,0.7);
      }
      .bottom-tab.active.has-update::before { display:none; }
    `;
    document.head.appendChild(style);
  }

  function ensureGroup(tabId) {
    const header = document.querySelector('.bottom-panel-actions');
    if (!header) return null;
    const existing = header.querySelector(`.bpa-group[data-tab="${tabId}"]`);
    if (existing) return existing;

    const group = document.createElement('div');
    group.className = 'bpa-group';
    group.dataset.tab = tabId;
    group.style.display = 'none';

    (CONFIGS[tabId] || []).forEach(action => {
      const btn = document.createElement('button');
      btn.className = 'bpa-btn';
      btn.textContent = action.label;
      btn.title = action.title;
      btn.dataset.action = action.id;
      btn.addEventListener('click', async (ev) => {
        ev.preventDefault();
        try { await action.handler(btn); }
        catch (err) { logSafe(`✗ ${action.label}: ${err?.message || err}`, 'error'); }
      });
      group.appendChild(btn);
    });

    // Insert before the default clear/close actions
    const clearBtn = header.querySelector('#clearOutputBtn');
    if (clearBtn) header.insertBefore(group, clearBtn);
    else header.prepend(group);
    return group;
  }

  function syncVisibility() {
    const activeTab = document.querySelector('.bottom-tab.active')?.dataset.tab || 'output';
    document.querySelectorAll('.bottom-panel-actions .bpa-group').forEach(g => {
      g.style.display = (g.dataset.tab === activeTab) ? 'flex' : 'none';
    });
  }

  /* ────────── OUTPUT handlers ────────── */
  function cycleOutputFilter(btn) {
    const pane = document.getElementById('pane-output');
    if (!pane) return;
    const current = pane.dataset.filter || 'all';
    const idx = FILTER_STATES.indexOf(current);
    const next = FILTER_STATES[(idx + 1) % FILTER_STATES.length];
    pane.dataset.filter = next;
    btn.textContent = next === 'all' ? 'All' : next[0].toUpperCase() + next.slice(1);
    if (next === 'all') btn.removeAttribute('data-filter');
    else btn.dataset.filter = next;
    logSafe(`ℹ OUTPUT filter: ${next}`, 'info');
  }

  function collectOutputLines() {
    const pane = document.getElementById('pane-output');
    if (!pane) return '';
    return Array.from(pane.querySelectorAll('.output-line'))
      .map(el => {
        const sev = el.classList.contains('error') ? 'ERROR  '
                  : el.classList.contains('warning') ? 'WARN   '
                  : el.classList.contains('success') ? 'OK     '
                  : 'INFO   ';
        return `${sev}${(el.textContent || '').trim()}`;
      })
      .join('\n');
  }

  async function copyOutput() {
    const txt = collectOutputLines();
    if (!txt.trim()) { logSafe('⚠ OUTPUT vacío', 'warning'); return; }
    await navigator.clipboard.writeText(txt);
    logSafe(`✓ ${txt.split('\n').length} líneas copiadas`, 'success');
  }

  async function saveOutput() {
    const txt = collectOutputLines();
    if (!txt.trim()) { logSafe('⚠ OUTPUT vacío', 'warning'); return; }
    await saveViaDialog(
      `synbio_studio_${new Date().toISOString().replace(/[:.]/g, '-')}.log`,
      txt,
      [{ name: 'Log', extensions: ['log', 'txt'] }]
    );
  }

  /* ────────── PROBLEMS handlers ────────── */
  function collectProblems() {
    const pane = document.getElementById('pane-problems');
    if (!pane) return [];
    return Array.from(pane.querySelectorAll('[data-problem-line]')).map(row => {
      const line = Number(row.dataset.problemLine || 1);
      const col  = Number(row.dataset.problemCol || 1);
      const msg  = row.querySelector('div > div:first-child')?.textContent?.trim() || row.textContent.trim();
      const source = row.querySelector('div:last-child')?.textContent?.trim() || 'Live';
      const borderColor = (row.getAttribute('style') || '').match(/border-left:3px solid ([^;]+)/)?.[1] || '';
      const severity = /f85149/i.test(borderColor) ? 'error'
                     : /d29922/i.test(borderColor) ? 'warning'
                     : 'info';
      return { line, col, severity, message: msg, source };
    });
  }

  function quietProblemsLine() {
    const pane = document.getElementById('pane-problems');
    const line = pane && pane.dataset.coverageSummary;
    return line || 'Sin problemas en las 0 comprobaciones ejecutadas; 0 calladas.';
  }

  async function copyProblems() {
    const items = collectProblems();
    if (!items.length) { logSafe(`✓ ${quietProblemsLine()}`, 'success'); return; }
    const txt = items.map(p =>
      `[${p.severity.toUpperCase()}] Ln ${p.line}, Col ${p.col} · ${p.message} (${p.source})`
    ).join('\n');
    await navigator.clipboard.writeText(txt);
    logSafe(`✓ ${items.length} diagnósticos copiados`, 'success');
  }

  async function exportProblemsJson() {
    const items = collectProblems();
    if (!items.length) { logSafe(`✓ ${quietProblemsLine()}`, 'success'); return; }
    await saveViaDialog(
      'diagnostics.json',
      JSON.stringify({ generated: new Date().toISOString(), count: items.length, diagnostics: items }, null, 2),
      [{ name: 'JSON', extensions: ['json'] }, { name: 'Text', extensions: ['txt'] }]
    );
  }

  function jumpToFirstProblem() {
    const pane = document.getElementById('pane-problems');
    const row = pane?.querySelector('[data-problem-line]');
    if (!row) { logSafe(`✓ ${quietProblemsLine()}`, 'success'); return; }
    // Trigger the existing delegated click handler in app.js that reveals the editor line
    row.click();
  }

  /* ────────── Shared utilities ────────── */
  async function saveViaDialog(defaultName, text, filters) {
    if (!window.synbio?.showSaveDialog || !window.synbio?.writeFile) {
      if (window.SynBioBrowserImport?.downloadText) {
        window.SynBioBrowserImport.downloadText(defaultName, text, 'text/plain;charset=utf-8');
        logSafe(`✓ Descargado como ${defaultName}`, 'success');
        return;
      }
      logSafe('✗ API de guardado no disponible', 'error');
      return;
    }
    const r = await window.synbio.showSaveDialog({ title: `Guardar ${defaultName}`, defaultPath: defaultName, filters });
    if (r.canceled || !r.filePath) return;
    const w = await window.synbio.writeFile(r.filePath, text);
    if (w?.success) logSafe(`✓ Guardado en ${r.filePath}`, 'success');
    else logSafe(`✗ Error guardando: ${w?.error || 'desconocido'}`, 'error');
  }

  function logSafe(msg, level = 'info') {
    const fn = window._synbioLog || console.log;
    try { fn(msg, level); } catch { console.log(msg); }
  }

  /* ────────── Boot ────────── */
  function init() {
    injectStyles();
    Object.keys(CONFIGS).forEach(ensureGroup);
    syncVisibility();

    // Track active tab changes
    document.querySelectorAll('.bottom-tab').forEach(tab => {
      tab.addEventListener('click', () => setTimeout(syncVisibility, 0));
    });
    // Also observe class changes on the tab bar (in case tabs switch programmatically)
    const tabsBar = document.querySelector('.bottom-panel-tabs');
    if (tabsBar) {
      new MutationObserver(syncVisibility).observe(tabsBar, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }

    initKeybindings();
    addTabTooltips();

    // Badge refresh — on compile, on tab click (clears the dot), and every 1.5s
    // for OUTPUT/PROBLEMS which mutate continuously without firing events.
    refreshBadges();
    window.addEventListener('synbio:compile-updated', refreshBadges);
    document.querySelectorAll('.bottom-tab').forEach(t =>
      t.addEventListener('click', () => setTimeout(refreshBadges, 30))
    );
    setInterval(refreshBadges, 1500);
  }

  /* ────────── Keyboard navigation ────────── */
  // Ctrl+Alt+1..9 → switch bottom tab in declared order
  // F8 / Shift+F8 → next / previous problem (cycles)
  // Ctrl+Alt+0   → focus the active pane
  const TAB_ORDER = ['output', 'problems', 'terminal', 'ports', 'llvm-ir', 'sbol-sbml', 'opentrons', 'cost', 'protocol', 'analysis'];

  function initKeybindings() {
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey && e.altKey) && e.key !== 'F8') return;
      // Avoid hijacking when typing in the editor's own widgets
      const tag = (e.target?.tagName || '').toLowerCase();
      if (e.key !== 'F8' && (tag === 'input' || tag === 'textarea')) return;

      if (e.ctrlKey && e.altKey && /^[0-9]$/.test(e.key)) {
        const idx = e.key === '0' ? -1 : (parseInt(e.key, 10) - 1);
        if (idx === -1) {
          const active = document.querySelector('.bottom-pane.active');
          if (active) { e.preventDefault(); active.focus?.(); active.scrollIntoView?.({ block: 'nearest' }); }
          return;
        }
        const tab = TAB_ORDER[idx];
        const el = document.querySelector(`.bottom-tab[data-tab="${tab}"]`);
        if (el) { e.preventDefault(); el.click(); logSafe(`⌨ Bottom tab: ${tab.toUpperCase()}`, 'info'); }
        return;
      }

      if (e.key === 'F8') {
        e.preventDefault();
        cycleProblem(e.shiftKey ? -1 : +1);
      }
    });
  }

  function cycleProblem(direction) {
    const pane = document.getElementById('pane-problems');
    const rows = pane ? Array.from(pane.querySelectorAll('[data-problem-line]')) : [];
    if (!rows.length) { logSafe(`✓ ${quietProblemsLine()}`, 'success'); return; }
    // Make sure the problems tab is visible so the click handler can reveal lines
    document.querySelector('.bottom-tab[data-tab="problems"]')?.click();
    const cur = parseInt(pane.dataset.problemCursor || '-1', 10);
    const next = ((cur + direction) % rows.length + rows.length) % rows.length;
    pane.dataset.problemCursor = String(next);
    const row = rows[next];
    row?.click();
    rows.forEach(r => (r.style.outline = ''));
    if (row) row.style.outline = '2px solid #58a6ff';
    logSafe(`⌨ Problema ${next + 1}/${rows.length}`, 'info');
  }

  function addTabTooltips() {
    TAB_ORDER.forEach((tab, idx) => {
      const el = document.querySelector(`.bottom-tab[data-tab="${tab}"]`);
      if (!el) return;
      const base = el.title || el.textContent.trim();
      const shortcut = idx < 9 ? ` — Ctrl+Alt+${idx + 1}` : '';
      el.title = `${base}${shortcut}`;
    });
    const problemsTab = document.querySelector('.bottom-tab[data-tab="problems"]');
    if (problemsTab) problemsTab.title += ' · F8 = next, Shift+F8 = prev';
  }

  window.BottomPanelActions = { init, refresh: syncVisibility, cycleProblem, refreshBadges };

  /* ────────── Tab badges (counters) ────────── */
  const TAB_LAST_SEEN = {};   // tabId → last hash of content when tab was active
  const TAB_HASH      = {};   // tabId → current hash

  function setBadge(tabId, text, kind) {
    const el = document.querySelector(`.bottom-tab[data-tab="${tabId}"]`);
    if (!el) return;
    let badge = el.querySelector(':scope > .bpa-badge');
    if (!text) { badge?.remove(); return; }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'bpa-badge';
      el.appendChild(badge);
    }
    badge.textContent = text;
    badge.classList.remove('error', 'warning', 'fresh', 'info');
    if (kind) badge.classList.add(kind);
  }

  function markFreshness(tabId, hash) {
    const el = document.querySelector(`.bottom-tab[data-tab="${tabId}"]`);
    if (!el) return;
    TAB_HASH[tabId] = hash;
    const isActive = el.classList.contains('active');
    if (isActive) {
      TAB_LAST_SEEN[tabId] = hash;
      el.classList.remove('has-update');
    } else if (TAB_LAST_SEEN[tabId] !== hash && hash) {
      el.classList.add('has-update');
    }
  }

  function cheapHash(s) {
    if (!s) return '';
    let h = 0;
    const str = String(s);
    for (let i = 0; i < str.length; i += 7) h = (h * 31 + str.charCodeAt(i)) | 0;
    return `${str.length}:${h}`;
  }

  function refreshBadges() {
    const comp  = window._synbioState?.lastCompilation || null;
    const counts = countBySeverity('#pane-output');

    // OUTPUT — cap to 99+
    const outTotal = counts.total;
    if (outTotal > 0) {
      const kind = counts.error ? 'error' : counts.warning ? 'warning' : 'info';
      setBadge('output', outTotal > 99 ? '99+' : String(outTotal), kind);
    } else setBadge('output', '');

    // PROBLEMS — show error count (or warning fallback)
    const probs = countProblemsBySeverity();
    if (probs.error)        setBadge('problems', String(probs.error),   'error');
    else if (probs.warning) setBadge('problems', String(probs.warning), 'warning');
    else if (probs.info)    setBadge('problems', String(probs.info),    'info');
    else                    setBadge('problems', '');

    // TERMINAL — number of open xterm sessions, if API available
    const term = window.SynBioTerminal;
    const nSessions = (typeof term?.listTerminals === 'function')
      ? (term.listTerminals()?.length || 0)
      : 0;
    setBadge('terminal', nSessions ? String(nSessions) : '', 'info');

    // Compiler-output tabs — show "✓" or line counts when populated
    const sbolLen = readPre('sbol-content').length;
    const sbmlLen = readPre('sbml-content').length;
    const llvmLen = readPre('llvm-ir-content').length;
    const otLen   = readPre('opentrons-content').length;

    badgeForLength('llvm-ir',   llvmLen,             comp?.llvm_ir);
    badgeForLength('sbol-sbml', sbolLen + sbmlLen,   comp?.sbol || comp?.sbml);
    badgeForLength('opentrons', otLen,               comp?.opentrons);
    badgeFromCost('cost',                            comp?.cost_estimate);
    badgeFromMd('protocol',                          comp?.protocol);
    badgeForAnalysis('analysis',                     comp);

    // Freshness dots — based on the same hashes as the badges
    markFreshness('llvm-ir',   String(llvmLen));
    markFreshness('sbol-sbml', String(sbolLen + sbmlLen));
    markFreshness('opentrons', String(otLen));
    markFreshness('cost',      cheapHash(JSON.stringify(comp?.cost_estimate || '')));
    markFreshness('protocol',  cheapHash(comp?.protocol || ''));
    markFreshness('analysis',  cheapHash(JSON.stringify({ m: comp?.mir_analysis, o: comp?.optimization_report })));
    markFreshness('output',    String(outTotal));
    markFreshness('problems',  `${probs.error}/${probs.warning}/${probs.info}`);
  }

  function badgeForLength(tabId, totalLen, isCompiled) {
    if (!totalLen) { setBadge(tabId, ''); return; }
    setBadge(tabId, '✓', isCompiled ? 'fresh' : 'info');
  }
  function badgeFromCost(tabId, ce) {
    if (!ce?.total_cost_usd) { setBadge(tabId, ''); return; }
    setBadge(tabId, `$${Math.round(ce.total_cost_usd)}`, 'fresh');
  }
  function badgeFromMd(tabId, md) {
    if (!md || !String(md).trim()) { setBadge(tabId, ''); return; }
    setBadge(tabId, '✓', 'fresh');
  }
  function badgeForAnalysis(tabId, comp) {
    const has = !!(comp?.mir_analysis || comp?.optimization_report);
    if (!has) { setBadge(tabId, ''); return; }
    const m = comp.mir_analysis || {};
    const issues = (m.ownership_violations?.length || 0) + (m.crosstalk_warnings?.length || 0);
    setBadge(tabId, issues ? String(issues) : '✓', issues ? 'warning' : 'fresh');
  }

  function countBySeverity(selector) {
    const pane = document.querySelector(selector);
    if (!pane) return { total: 0, error: 0, warning: 0, info: 0 };
    const lines = pane.querySelectorAll('.output-line');
    let error = 0, warning = 0, info = 0;
    lines.forEach(el => {
      if (el.classList.contains('error'))      error++;
      else if (el.classList.contains('warning')) warning++;
      else info++;
    });
    return { total: lines.length, error, warning, info };
  }
  function countProblemsBySeverity() {
    const items = collectProblems();
    const out = { error: 0, warning: 0, info: 0 };
    items.forEach(p => { if (out[p.severity] !== undefined) out[p.severity]++; });
    return out;
  }
  function readPre(id) {
    const el = document.getElementById(id);
    return el ? (el.textContent || '').replace(/^Compile to generate.*/i, '').trim() : '';
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
