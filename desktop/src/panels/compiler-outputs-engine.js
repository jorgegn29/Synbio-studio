/* ============================================================================
   SynBio Studio — Compiler Outputs Engine (compiler-outputs-engine.js)

   Injects real, working toolbars into each bottom-panel compiler tab:
     • LLVM IR        — Copy, Save .ll, Word-wrap, Re-compile
     • SBOL / SBML    — Copy, Save .rdf / .xml, Open SBOL Visual, Send to Simulator
     • OpenTrons      — Copy, Save .py, Open OT-2 panel, Upload to robot
     • Cost           — Export CSV, Request quote (opens synth providers)

   Each toolbar shows a freshness badge (live · compiled) synced with
   `window._synbioState.lastCompilation`. Buttons degrade gracefully when
   no content is available and log to the integrated Output channel.
   ============================================================================ */
(function () {
  'use strict';

  const PANES = {
    'llvm-ir': {
      title: 'LLVM IR',
      contentId: 'llvm-ir-content',
      stateKey: 'llvm_ir',
      filters: [
        { name: 'LLVM IR', extensions: ['ll'] },
        { name: 'Text',    extensions: ['txt'] },
      ],
      defaultExt: 'll',
      buildActions: (ctx) => [
        { id: 'copy',     label: 'Copy',        primary: true, handler: () => copyText(ctx.text(), 'LLVM IR') },
        { id: 'save',     label: 'Save .ll…',   handler: () => saveAs(ctx.text(), 'llvm_ir.ll', ctx.filters) },
        { id: 'recompile',label: 'Re-compile',  handler: () => triggerCompile() },
        { id: 'terminal', label: 'Echo → Terminal', handler: () => echoToTerminal('LLVM IR', ctx.text()) },
      ],
    },
    'sbol-sbml': {
      title: 'SBOL / SBML',
      // This pane hosts two <pre> blocks; we target the whole pane differently
      dual: true,
      buildActions: () => [
        { id: 'copy-sbol', label: 'Copy SBOL',    primary: true, handler: () => copyText(readPre('sbol-content'), 'SBOL') },
        { id: 'save-sbol', label: 'Save .sbol…',  handler: () => saveAs(readPre('sbol-content'), 'design.sbol', [
          { name: 'SBOL 3 (RDF/XML)', extensions: ['sbol', 'rdf', 'xml'] }, { name: 'Text', extensions: ['txt'] }]) },
        { id: 'open-visual', label: 'Open SBOL Visual', handler: () => openSBOLVisual() },
        { id: 'copy-sbml', label: 'Copy SBML',    handler: () => copyText(readPre('sbml-content'), 'SBML') },
        { id: 'save-sbml', label: 'Save .xml…',   handler: () => saveAs(readPre('sbml-content'), 'model.sbml.xml', [
          { name: 'SBML L3',   extensions: ['xml', 'sbml'] }, { name: 'Text', extensions: ['txt'] }]) },
        { id: 'simulate',  label: 'Send to Simulator', handler: () => sendToSimulator(readPre('sbml-content')) },
      ],
    },
    'opentrons': {
      title: 'OpenTrons',
      contentId: 'opentrons-content',
      stateKey: 'opentrons',
      filters: [
        { name: 'Python Protocol', extensions: ['py'] },
        { name: 'Text',            extensions: ['txt'] },
      ],
      defaultExt: 'py',
      buildActions: (ctx) => [
        { id: 'copy', label: 'Copy',      primary: true, handler: () => copyText(ctx.text(), 'OT-2 protocol') },
        { id: 'save', label: 'Save .py…', handler: () => saveAs(ctx.text(), 'ot2_protocol.py', ctx.filters) },
        { id: 'open-ot', label: 'Open OT-2 Panel', handler: () => openOpentronsPanel() },
        { id: 'upload', label: 'Upload to OT-2', handler: () => uploadProtocolToOT2(ctx.text()) },
      ],
    },
    'cost': {
      title: 'Cost',
      contentId: 'cost-content',
      stateKey: 'cost_estimate',
      isHtml: true,
      buildActions: () => [
        { id: 'csv',    label: 'Export CSV',    primary: true, handler: () => exportCostCsv() },
        { id: 'order',  label: 'Hoja de pedido', handler: () => exportFragmentOrder() },
        { id: 'frag-screen', label: 'Cribado de fragmentos', handler: () => exportFragmentScreen() },
        { id: 'clip',   label: 'Copy summary',  handler: () => copyCostSummary() },
        { id: 'quote',  label: 'Request quote', handler: () => openSynthProviders() },
      ],
    },
    'protocol': {
      title: 'Protocol',
      contentId: 'protocol-content',
      stateKey: 'protocol',
      isHtml: true,
      buildActions: () => [
        { id: 'copy-md', label: 'Copy Markdown', primary: true, handler: () => copyProtocolMarkdown() },
        { id: 'save-md', label: 'Save .md…',     handler: () => saveProtocolMarkdown() },
        { id: 'gen-ot', label: 'Send to OT-2',   handler: () => sendProtocolToOT2() },
      ],
    },
    'analysis': {
      title: 'Analysis',
      contentId: 'analysis-content',
      stateKeys: ['mir_analysis', 'optimization_report'],
      isHtml: true,
      buildActions: () => [
        { id: 'copy-json', label: 'Copy JSON', primary: true, handler: () => copyAnalysisJson() },
        { id: 'save-json', label: 'Save .json…', handler: () => saveAnalysisJson() },
        { id: 'open-problems', label: 'Open Problems', handler: () => { document.querySelector('.bottom-tab[data-tab="problems"]')?.click(); } },
      ],
    },
  };

  /* ───────────────────────── Toolbar DOM ───────────────────────── */
  function injectStyles() {
    if (document.getElementById('compilerOutputsStyles')) return;
    const css = `
      .co-toolbar { display:flex; align-items:center; gap:6px; flex-wrap:wrap;
        padding:6px 10px; background:#1b1f24; border-bottom:1px solid #30363d;
        font-family:'Segoe UI',system-ui,sans-serif; font-size:11px; color:#c9d1d9; }
      .co-toolbar .co-title { font-weight:700; color:#f0f6fc; margin-right:4px; }
      .co-toolbar .co-badge { padding:2px 8px; border-radius:999px; font-size:10px;
        font-weight:700; letter-spacing:0.04em; text-transform:uppercase; }
      .co-toolbar .co-badge.live     { background:#1f2733; color:#79c0ff; border:1px solid #264668; }
      .co-toolbar .co-badge.compiled { background:#122d1f; color:#3fb950; border:1px solid #1e523a; }
      .co-toolbar .co-badge.empty    { background:#2d1f1f; color:#f85149; border:1px solid #532525; }
      .co-toolbar .co-meta   { color:#8b949e; margin-left:2px; }
      .co-toolbar .co-spacer { flex:1; }
      .co-toolbar .co-btn { cursor:pointer; background:#21262d; color:#c9d1d9;
        border:1px solid #30363d; border-radius:6px; padding:4px 10px; font-size:11px;
        font-weight:600; transition:background .15s, border-color .15s; }
      .co-toolbar .co-btn:hover { background:#30363d; border-color:#3d434a; }
      .co-toolbar .co-btn.primary { background:#238636; border-color:#2ea043; color:#fff; }
      .co-toolbar .co-btn.primary:hover { background:#2ea043; }
      .co-toolbar .co-btn:disabled { opacity:0.45; cursor:not-allowed; }
      /* Make each pane a flex column so the toolbar sits above the content */
      #pane-llvm-ir, #pane-opentrons, #pane-sbol-sbml, #pane-cost, #pane-protocol, #pane-analysis {
        flex-direction:column;
      }
      #pane-llvm-ir:not(.active), #pane-opentrons:not(.active), #pane-sbol-sbml:not(.active),
      #pane-cost:not(.active), #pane-protocol:not(.active), #pane-analysis:not(.active) {
        display:none !important;
      }
      #pane-llvm-ir.active, #pane-opentrons.active, #pane-sbol-sbml.active,
      #pane-cost.active, #pane-protocol.active, #pane-analysis.active {
        display:flex !important;
      }
      #pane-llvm-ir > pre, #pane-opentrons > pre { flex:1; min-height:0; }
      #pane-sbol-sbml > div[style*="display:flex"] { flex:1; min-height:0; }
      #pane-cost > #cost-content,
      #pane-protocol > #protocol-content,
      #pane-analysis > #analysis-content { flex:1; min-height:0; }
      .co-workbench {
        flex:1; min-height:0; overflow:hidden; display:grid;
        grid-template-columns:minmax(0,1fr) minmax(250px,340px);
        border-top:1px solid rgba(48,54,61,0.4); background:#0d1117;
      }
      .co-main-region { min-width:0; min-height:0; overflow:auto; display:flex; flex-direction:column; }
      .co-main-region > pre,
      .co-main-region > div:not(.co-sbol-visual-host) { flex:1; min-height:0; }
      .co-inspector {
        min-width:0; min-height:0; overflow:auto; border-left:1px solid #30363d;
        background:#10151c; padding:10px; display:grid; align-content:start; gap:10px;
        font-family:'Segoe UI',system-ui,sans-serif; color:#c9d1d9;
      }
      .co-section { border:1px solid #30363d; border-radius:6px; background:#0d1117; overflow:hidden; }
      .co-section-head { display:flex; align-items:center; justify-content:space-between; gap:8px;
        padding:7px 9px; border-bottom:1px solid #21262d; color:#f0f6fc; font-size:11px; font-weight:800; }
      .co-section-body { padding:8px 9px; display:grid; gap:8px; }
      .co-kpis { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
      .co-kpi { border:1px solid #21262d; border-radius:5px; padding:7px; background:#111922; min-width:0; }
      .co-kpi span { display:block; color:#8b949e; font-size:10px; line-height:1.2; }
      .co-kpi strong { display:block; margin-top:3px; color:#e6edf3; font-size:15px; line-height:1.15; overflow:hidden; text-overflow:ellipsis; }
      .co-chip-row { display:flex; flex-wrap:wrap; gap:5px; }
      .co-chip { border:1px solid #30363d; background:#161b22; color:#c9d1d9; border-radius:999px; padding:3px 7px; font-size:10px; font-weight:700; }
      .co-chip.ok { border-color:#1e523a; color:#7ee787; background:#10281d; }
      .co-chip.warn { border-color:#6b4f16; color:#e3b341; background:#261d0a; }
      .co-chip.err { border-color:#6e2a2a; color:#ffa198; background:#2b1212; }
      .co-mini-table { width:100%; border-collapse:collapse; font-size:10.5px; }
      .co-mini-table th, .co-mini-table td { padding:4px 5px; border-bottom:1px solid #21262d; text-align:left; vertical-align:top; }
      .co-mini-table th { color:#8b949e; font-weight:800; text-transform:uppercase; font-size:9px; }
      .co-mini-table td:last-child, .co-mini-table th:last-child { text-align:right; }
      .co-action-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
      .co-mini-btn { border:1px solid #30363d; background:#21262d; color:#c9d1d9; border-radius:5px;
        padding:6px 8px; font-size:10.5px; font-weight:800; cursor:pointer; min-width:0; }
      .co-mini-btn:hover { border-color:#58a6ff; color:#f0f6fc; background:#263242; }
      .co-mini-btn.primary { border-color:#238636; background:#1b6f2b; color:#fff; }
      .co-mini-btn.danger { border-color:#6e2a2a; color:#ffa198; background:#2b1212; }
      .co-jump-list { display:grid; gap:4px; max-height:140px; overflow:auto; }
      .co-jump-item { border:1px solid #21262d; background:#0f141b; color:#c9d1d9; border-radius:5px;
        padding:5px 7px; font:11px 'Cascadia Code',Consolas,monospace; cursor:pointer; text-align:left; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .co-jump-item:hover { border-color:#58a6ff; color:#79c0ff; }
      .co-empty-state { border:1px dashed #30363d; border-radius:6px; padding:12px; color:#8b949e; font-size:12px; line-height:1.45; }
      .co-sbol-visual-host { flex:0 0 auto; min-height:120px; max-height:220px; overflow:auto; border-bottom:1px solid #30363d; background:#080c10; }
      .co-sbol-visual-host svg { width:100%; min-width:520px; display:block; }
      .co-deck-preview svg { width:100%; height:auto; display:block; background:#080c10; border-radius:5px; }
      .co-status-line { font-size:11px; color:#8b949e; line-height:1.45; }
      .co-status-line strong { color:#e6edf3; }
      @media (max-width: 960px) {
        .co-workbench { grid-template-columns:minmax(0,1fr); }
        .co-inspector { border-left:0; border-top:1px solid #30363d; max-height:190px; }
      }
    `;
    const style = document.createElement('style');
    style.id = 'compilerOutputsStyles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function buildToolbar(paneId, cfg) {
    const pane = document.getElementById(`pane-${paneId}`);
    if (!pane) return null;
    if (pane.querySelector(':scope > .co-toolbar')) {
      return pane.querySelector(':scope > .co-toolbar');
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'co-toolbar';
    toolbar.dataset.paneId = paneId;
    toolbar.innerHTML = `
      <span class="co-title">${cfg.title}</span>
      <span class="co-badge empty" data-role="badge">empty</span>
      <span class="co-meta"   data-role="meta"></span>
      <span class="co-spacer"></span>
    `;
    pane.prepend(toolbar);

    renderActions(paneId, cfg, toolbar);
    return toolbar;
  }

  function paneContext(paneId, cfg) {
    return {
      paneId,
      text: () => cfg.dual ? `${readPre('sbol-content')}\n\n---\n\n${readPre('sbml-content')}` : readPre(cfg.contentId),
      filters: cfg.filters || [{ name: 'Text', extensions: ['txt'] }],
    };
  }

  function renderActions(paneId, cfg, toolbar) {
    // Remove existing action buttons (keep badge/meta/spacer)
    toolbar.querySelectorAll('.co-btn').forEach(btn => btn.remove());
    const ctx = paneContext(paneId, cfg);
    const actions = cfg.buildActions(ctx);
    actions.forEach(action => {
      const btn = document.createElement('button');
      btn.className = `co-btn${action.primary ? ' primary' : ''}`;
      btn.dataset.action = action.id;
      btn.textContent = action.label;
      btn.addEventListener('click', async (ev) => {
        ev.preventDefault();
        try {
          await action.handler();
        } catch (err) {
          logSafe(`✗ Acción '${action.label}' falló: ${err?.message || err}`, 'error');
        }
      });
      toolbar.appendChild(btn);
    });
    updateToolbarState(paneId, cfg, toolbar);
    ensureOperationalSurface(paneId);
  }

  /* ───────────────────────── Operational bottom workbench ───────────────────────── */
  function ensureOperationalSurface(paneId) {
    const pane = document.getElementById(`pane-${paneId}`);
    if (!pane || pane.dataset.coWorkbenchReady === '1') return;

    const existing = Array.from(pane.children).filter(node => !node.classList.contains('co-toolbar'));
    const workbench = document.createElement('div');
    workbench.className = `co-workbench co-workbench-${paneId}`;
    workbench.dataset.paneId = paneId;

    const main = document.createElement('div');
    main.className = 'co-main-region';
    main.dataset.role = 'main';
    existing.forEach(node => main.appendChild(node));

    const inspector = document.createElement('aside');
    inspector.className = 'co-inspector';
    inspector.dataset.role = 'inspector';

    workbench.appendChild(main);
    workbench.appendChild(inspector);
    pane.appendChild(workbench);
    pane.dataset.coWorkbenchReady = '1';
  }

  function renderOperationalPane(paneId) {
    ensureOperationalSurface(paneId);
    const pane = document.getElementById(`pane-${paneId}`);
    const main = pane?.querySelector('[data-role="main"]');
    const inspector = pane?.querySelector('[data-role="inspector"]');
    if (!pane || !main || !inspector) return;

    const ctx = getWorkbenchContext();
    if (paneId === 'llvm-ir') renderLLVMWorkbench(main, inspector, ctx);
    else if (paneId === 'sbol-sbml') renderSBOLWorkbench(main, inspector, ctx);
    else if (paneId === 'opentrons') renderOpentronsWorkbench(main, inspector, ctx);
    else if (paneId === 'cost') renderCostWorkbench(main, inspector, ctx);
    else if (paneId === 'protocol') renderProtocolWorkbench(main, inspector, ctx);
    else if (paneId === 'analysis') renderAnalysisWorkbench(main, inspector, ctx);
    bindOperationalCommands(pane);
  }

  function getWorkbenchContext() {
    const state = window._synbioState || {};
    const source = state.editor?.getModel?.()?.getValue?.()
      || state.activeFile?.model?.getValue?.()
      || '';
    let snapshot = null;
    try { snapshot = window._synbioAPI?.getActiveWorkspaceSnapshot?.() || null; } catch (_) {}
    const compilation = state.lastCompilation || null;
    const fresh = !!(compilation && state.lastCompilationSource === source);
    return {
      state,
      source,
      snapshot,
      compilation,
      fresh,
      fileName: snapshot?.fileName || state.activeFile?.name || 'draft.bio',
    };
  }

  function renderLLVMWorkbench(_main, inspector, ctx) {
    const text = readPre('llvm-ir-content');
    const stats = analyzeLLVM(text);
    const passList = ctx.compilation?.optimization_report?.passes_run || [];
    inspector.innerHTML = `
      ${section('LLVM Module', `
        <div class="co-kpis">
          ${kpi('Functions', stats.functions.length)}
          ${kpi('Blocks', stats.basicBlocks)}
          ${kpi('Instructions', stats.instructions)}
          ${kpi('Globals', stats.globals)}
        </div>
        <div class="co-chip-row">
          ${chip(ctx.fresh ? 'compiled fresh' : 'live/draft', ctx.fresh ? 'ok' : 'warn')}
          ${chip(`${stats.lines} lines`, 'info')}
          ${passList.slice(0, 3).map(p => chip(p, 'ok')).join('')}
        </div>
      `)}
      ${section('Hotspots', renderInstructionBreakdown(stats))}
      ${section('Symbols', stats.functions.length ? `<div class="co-jump-list">${stats.functions.slice(0, 18).map(fn => `<button class="co-jump-item" data-co-cmd="jump-pre" data-pre="llvm-ir-content" data-line="${fn.line}" title="Line ${fn.line}">@${escHTML(fn.name)}</button>`).join('')}</div>` : emptyState('No hay funciones LLVM detectadas todavia.'))}
      ${section('Commands', actionGrid([
        ['Re-compile', 'recompile', 'primary'],
        ['Echo terminal', 'echo-llvm', ''],
        ['Copy IR', 'copy-llvm', ''],
        ['Open terminal', 'open-terminal', ''],
      ]))}
    `;
  }

  function renderSBOLWorkbench(main, inspector, ctx) {
    const visualHost = ensureVisualHost(main, 'co-sbol-visual-host');
    const visual = buildSBOLVisual(ctx.source);
    visualHost.innerHTML = visual.svg || emptyState(visual.reason || 'No hay diagrama SBOL para este buffer.');

    const sbol = readPre('sbol-content');
    const sbml = readPre('sbml-content');
    const sbolXml = validateXml(sbol);
    const sbmlXml = validateXml(sbml);
    const circuits = visual.design?.circuits || [];
    const partCount = circuits.reduce((total, circuit) => total + (circuit.parts?.length || 0), 0);

    inspector.innerHTML = `
      ${section('SBOL/SBML Graph', `
        <div class="co-kpis">
          ${kpi('Circuits', circuits.length)}
          ${kpi('Parts', partCount)}
          ${kpi('SBOL lines', countLines(sbol))}
          ${kpi('SBML lines', countLines(sbml))}
        </div>
        <div class="co-chip-row">
          ${chip(sbolXml.ok ? 'SBOL XML OK' : 'SBOL pending', sbolXml.ok ? 'ok' : 'warn')}
          ${chip(sbmlXml.ok ? 'SBML XML OK' : 'SBML pending', sbmlXml.ok ? 'ok' : 'warn')}
        </div>
      `)}
      ${section('Circuit Parts', circuits.length ? renderPartsTable(circuits[0].parts || []) : emptyState('Sin circuito parseable en el BioScript activo.'))}
      ${section('Commands', actionGrid([
        ['SBOL Visual', 'open-sbol', 'primary'],
        ['Simulator', 'send-simulator', ''],
        ['Copy SBOL', 'copy-sbol', ''],
        ['Copy SBML', 'copy-sbml', ''],
      ]))}
    `;
  }

  function renderOpentronsWorkbench(_main, inspector, ctx) {
    const code = readPre('opentrons-content');
    const validation = validateOpentronsCode(code);
    const OT = window.OpentronsEngine;
    const template = OT?.PROTOCOL_TEMPLATES?.golden_gate || Object.values(OT?.PROTOCOL_TEMPLATES || {})[0] || null;
    const deckHtml = OT?.renderDeckMap ? OT.renderDeckMap(template?.deckLayout || {}) : '';
    const loadedLabware = countMatches(code, /protocol\.load_labware\(/g);
    const transfers = countMatches(code, /\.transfer\(/g) + countMatches(code, /\.distribute\(/g) + countMatches(code, /\.aspirate\(/g);
    const parts = ctx.snapshot?.partEntries || [];
    inspector.innerHTML = `
      ${section('OT-2 Protocol', `
        <div class="co-kpis">
          ${kpi('Lines', countLines(code))}
          ${kpi('Labware', loadedLabware)}
          ${kpi('Liquid ops', transfers)}
          ${kpi('Design parts', parts.length)}
        </div>
        <div class="co-chip-row">
          ${chip(validation.ok ? 'Python shape OK' : `${validation.errors.length} issues`, validation.ok ? 'ok' : 'err')}
          ${chip(OT?.connected ? 'robot connected' : 'robot offline', OT?.connected ? 'ok' : 'warn')}
        </div>
        ${validation.errors.length ? `<div class="co-status-line">${validation.errors.map(escHTML).join('<br>')}</div>` : ''}
      `)}
      ${section('Deck Preview', deckHtml ? `<div class="co-deck-preview">${deckHtml}</div>` : emptyState('Motor de deck no disponible.'))}
      ${section('Commands', actionGrid([
        ['Generate OT-2', 'generate-ot2', 'primary'],
        ['Validate', 'validate-ot2', ''],
        ['Open OT-2', 'open-ot2', ''],
        ['Upload', 'upload-ot2', 'danger'],
      ]))}
    `;
  }

  function renderCostWorkbench(_main, inspector, ctx) {
    const estimate = buildCostEstimate(ctx);
    inspector.innerHTML = `
      ${section('Synthesis Cost', `
        <div class="co-kpis">
          ${kpi('DNA bp', estimate.totalBp.toLocaleString())}
          ${kpi('Total USD', estimate.totalUsd != null ? `$${estimate.totalUsd.toFixed(2)}` : 'pending')}
          ${kpi('Providers', estimate.providers.length)}
          ${kpi('Source', estimate.source)}
        </div>
      `)}
      ${section('Provider Matrix', estimate.providers.length ? renderProviderTable(estimate.providers) : emptyState('Compila o agrega secuencias A/C/G/T para obtener cotizacion por proveedor.'))}
      ${section('Commands', actionGrid([
        ['Export CSV', 'export-cost', 'primary'],
        ['Hoja de pedido', 'order-sheet', 'primary'],
        ['Cribado de fragmentos', 'fragment-screen', 'primary'],
        ['Copy summary', 'copy-cost', ''],
        ['Quote panel', 'quote', ''],
        ['Lab metric', 'lab-cost', ''],
      ]))}
    `;
  }

  function renderProtocolWorkbench(_main, inspector, ctx) {
    const protocolMd = ctx.compilation?.protocol || '';
    const rendered = readPanelText('protocol-content');
    const stepCount = countProtocolSteps(protocolMd || rendered);
    const parts = ctx.snapshot?.partEntries || [];
    inspector.innerHTML = `
      ${section('Lab Protocol', `
        <div class="co-kpis">
          ${kpi('Steps', stepCount)}
          ${kpi('Parts', parts.length)}
          ${kpi('Lines', countLines(protocolMd || rendered))}
          ${kpi('Mode', protocolMd ? 'compiled' : 'live')}
        </div>
        <div class="co-chip-row">
          ${chip(ctx.snapshot?.biosafetyLevels?.[0] || 'BSL pending', ctx.snapshot?.biosafetyLevels?.length ? 'ok' : 'warn')}
          ${chip(ctx.snapshot?.organisms?.[0] || 'host pending', ctx.snapshot?.organisms?.length ? 'ok' : 'warn')}
        </div>
      `)}
      ${section('Run Handoff', renderProtocolHandoff(ctx))}
      ${section('Commands', actionGrid([
        ['Copy MD', 'copy-protocol', 'primary'],
        ['Save MD', 'save-protocol', ''],
        ['Lab Run step', 'lab-protocol', ''],
        ['Send OT-2', 'protocol-to-ot2', ''],
      ]))}
    `;
  }

  function renderAnalysisWorkbench(_main, inspector, ctx) {
    const bundle = getAnalysisBundle();
    const diagnostics = ctx.snapshot?.diagnostics || [];
    const issueCount = diagnostics.length
      + ((bundle.mir_analysis?.ownership_violations || []).length)
      + ((bundle.mir_analysis?.crosstalk_warnings || []).length)
      + ((ctx.compilation?.semantic_warnings || []).length);
    inspector.innerHTML = `
      ${section('Analysis State', `
        <div class="co-kpis">
          ${kpi('Issues', issueCount)}
          ${kpi('Errors', ctx.snapshot?.diagnosticSummary?.errors || 0)}
          ${kpi('Warnings', ctx.snapshot?.diagnosticSummary?.warnings || 0)}
          ${kpi('Reports', Object.keys(bundle).length)}
        </div>
        <div class="co-chip-row">
          ${chip(ctx.fresh ? 'compiled fresh' : 'live analysis', ctx.fresh ? 'ok' : 'warn')}
          ${chip(`${ctx.snapshot?.nonEmptyLines || 0} source lines`, 'info')}
        </div>
      `)}
      ${section('Top Findings', renderFindings(ctx, bundle))}
      ${section('Commands', actionGrid([
        ['Problems', 'open-problems', 'primary'],
        ['Copy JSON', 'copy-analysis', ''],
        ['Save JSON', 'save-analysis', ''],
        ['Lab capture', 'capture-analysis', ''],
      ]))}
    `;
  }

  function updateToolbarState(paneId, cfg, toolbar) {
    const badge = toolbar.querySelector('[data-role="badge"]');
    const meta  = toolbar.querySelector('[data-role="meta"]');
    const state = window._synbioState || {};
    const compilation = state.lastCompilation || null;

    let status = 'empty';
    let statusLabel = 'empty';
    let metaText = '';
    let hasContent = false;

    if (cfg.dual) {
      const sbol = readPre('sbol-content');
      const sbml = readPre('sbml-content');
      hasContent = hasRealContent(sbol) || hasRealContent(sbml);
      if (compilation?.sbol || compilation?.sbml) { status = 'compiled'; statusLabel = 'compiled'; }
      else if (hasContent) { status = 'live'; statusLabel = 'live preview'; }
      metaText = hasContent ? `${countLines(sbol)} SBOL · ${countLines(sbml)} SBML` : '';
    } else if (cfg.isHtml) {
      if (cfg.stateKey === 'cost_estimate') {
        hasContent = !!(compilation?.cost_estimate && compilation.cost_estimate.total_bp);
        if (hasContent) { status = 'compiled'; statusLabel = 'compiled'; }
        const ce = compilation?.cost_estimate;
        metaText = ce ? `${(ce.total_bp || 0).toLocaleString()} bp · $${(ce.total_cost_usd || 0).toFixed(2)} · ${(ce.providers || []).length} providers` : '';
      } else if (cfg.stateKey === 'protocol') {
        hasContent = !!(compilation?.protocol && String(compilation.protocol).trim());
        if (hasContent) { status = 'compiled'; statusLabel = 'compiled'; }
        else if (readPre(cfg.contentId).length > 80) { status = 'live'; statusLabel = 'live preview'; hasContent = true; }
        metaText = compilation?.protocol ? `${countLines(compilation.protocol)} lines · ${formatBytes(compilation.protocol.length)}` : '';
      } else if (cfg.stateKeys) {
        const present = cfg.stateKeys.filter(k => compilation?.[k]);
        hasContent = present.length > 0;
        if (hasContent) { status = 'compiled'; statusLabel = 'compiled'; }
        metaText = hasContent ? present.join(' · ') : '';
      }
    } else {
      const txt = readPre(cfg.contentId);
      hasContent = hasRealContent(txt);
      const fromCompiled = !!(compilation && cfg.stateKey && compilation[cfg.stateKey]);
      if (fromCompiled) { status = 'compiled'; statusLabel = 'compiled'; }
      else if (hasContent) { status = 'live'; statusLabel = 'live preview'; }
      metaText = hasContent ? `${countLines(txt)} lines · ${formatBytes(txt.length)}` : '';
    }

    if (badge) {
      badge.classList.remove('live', 'compiled', 'empty');
      badge.classList.add(status);
      badge.textContent = statusLabel;
    }
    if (meta) meta.textContent = metaText;

    toolbar.querySelectorAll('.co-btn').forEach(btn => {
      const act = btn.dataset.action;
      const disable =
        !hasContent && ['copy','save','copy-sbol','save-sbol','copy-sbml','save-sbml','csv','clip','terminal','upload','simulate','copy-md','save-md','gen-ot','copy-json','save-json'].includes(act);
      btn.disabled = disable;
    });
  }

  /* ───────────────────────── Utilities ───────────────────────── */
  function readPre(id) {
    const el = document.getElementById(id);
    return el ? (el.textContent || '') : '';
  }
  function hasRealContent(txt) {
    if (!txt) return false;
    const trimmed = String(txt).trim();
    if (!trimmed) return false;
    // Seed placeholder strings used by the index.html panes
    if (/^Compile to generate /i.test(trimmed)) return false;
    if (/^\(No .+\)$/i.test(trimmed)) return false;
    return true;
  }
  function countLines(txt) {
    if (!txt) return 0;
    return String(txt).split(/\r?\n/).length;
  }
  function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function escHTML(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function section(title, body) {
    return `<section class="co-section"><div class="co-section-head"><span>${escHTML(title)}</span></div><div class="co-section-body">${body}</div></section>`;
  }
  function kpi(label, value) { return `<div class="co-kpi"><span>${escHTML(label)}</span><strong>${escHTML(value)}</strong></div>`; }
  function chip(label, tone = '') { return `<span class="co-chip ${tone === 'info' ? '' : tone}">${escHTML(label)}</span>`; }
  function emptyState(text) { return `<div class="co-empty-state">${escHTML(text)}</div>`; }
  function actionGrid(items) {
    return `<div class="co-action-grid">${items.map(([label, cmd, tone]) => `<button class="co-mini-btn ${tone || ''}" data-co-cmd="${escHTML(cmd)}">${escHTML(label)}</button>`).join('')}</div>`;
  }

  function countMatches(text, regex) {
    if (!text || !regex) return 0;
    return (String(text).match(regex) || []).length;
  }

  function readPanelText(id) {
    const el = document.getElementById(id);
    return el ? String(el.innerText || el.textContent || '') : '';
  }

  function analyzeLLVM(text) {
    const real = hasRealContent(text);
    const lines = real ? String(text).split(/\r?\n/) : [];
    const functions = [];
    const opCounts = new Map();
    let basicBlocks = 0;
    let instructions = 0;
    let globals = 0;

    lines.forEach((line, index) => {
      const trimmed = line.trim();
      const fn = trimmed.match(/^define\b.*@([A-Za-z0-9_.$-]+)\s*\(/);
      if (fn) functions.push({ name: fn[1], line: index + 1 });
      if (/^@[A-Za-z0-9_.$-]+\s*=/.test(trimmed)) globals++;
      if (/^[A-Za-z0-9_.$-]+:\s*(;.*)?$/.test(trimmed)) basicBlocks++;
      if (!trimmed || trimmed.startsWith(';') || trimmed === '{' || trimmed === '}') return;
      if (/^(define|declare|source_filename|target|attributes|!|@)/.test(trimmed)) return;
      if (/^[A-Za-z0-9_.$-]+:\s*/.test(trimmed)) return;
      const op = (trimmed.match(/(?:=\s*)?([A-Za-z][A-Za-z0-9_.]*)\b/) || [])[1];
      if (op) {
        instructions++;
        opCounts.set(op, (opCounts.get(op) || 0) + 1);
      }
    });

    const topOps = Array.from(opCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
    return { real, lines: lines.length, functions, basicBlocks, instructions, globals, topOps };
  }

  function renderInstructionBreakdown(stats) {
    if (!stats.real || !stats.topOps.length) return emptyState('El IR aun no contiene instrucciones analizables.');
    return `<table class="co-mini-table"><thead><tr><th>Op</th><th>Count</th></tr></thead><tbody>${stats.topOps.map(([op, count]) => `<tr><td><code>${escHTML(op)}</code></td><td>${count}</td></tr>`).join('')}</tbody></table>`;
  }

  function ensureVisualHost(main, className) {
    let host = main.querySelector(`.${className}`);
    if (!host) {
      host = document.createElement('div');
      host.className = className;
      main.prepend(host);
    }
    return host;
  }

  function buildSBOLVisual(source) {
    const SBOL = window.SBOLVisual;
    if (!SBOL?.parseBioScript || !SBOL?.layoutDesign || !SBOL?.renderToSVG) return { svg: '', reason: 'SBOLVisual no esta cargado.' };
    const design = SBOL.parseBioScript(source || '');
    if (!design?.circuits?.length) return { svg: '', reason: 'El BioScript activo no expone circuitos o partes SBOL.' };
    const layout = SBOL.layoutDesign(design);
    if (!layout?.circuits?.length) return { svg: '', design, reason: 'El layout SBOL no produjo circuitos.' };
    return { design, layout, svg: SBOL.renderToSVG(layout, { showLabels: true, showDirectionArrows: true, padding: 18 }) };
  }

  function validateXml(text) {
    if (!hasRealContent(text)) return { ok: false, message: 'empty' };
    try {
      const doc = new DOMParser().parseFromString(String(text), 'application/xml');
      const err = doc.querySelector('parsererror');
      return err ? { ok: false, message: err.textContent || 'parsererror' } : { ok: true, message: 'ok' };
    } catch (error) {
      return { ok: false, message: error.message || 'invalid XML' };
    }
  }

  function renderPartsTable(parts = []) {
    if (!parts.length) return emptyState('No hay partes en el circuito activo.');
    return `<table class="co-mini-table"><thead><tr><th>Part</th><th>Type</th></tr></thead><tbody>${parts.slice(0, 10).map(part => `<tr><td>${escHTML(part.name || 'unnamed')}</td><td>${escHTML(part.type || 'part')}</td></tr>`).join('')}</tbody></table>`;
  }

  function validateOpentronsCode(code) {
    const errors = [];
    const text = hasRealContent(code) ? String(code) : '';
    if (!text) errors.push('No hay protocolo Python generado.');
    if (text && !/from\s+opentrons\s+import\s+protocol_api/.test(text)) errors.push('Falta import protocol_api.');
    if (text && !/def\s+run\s*\(\s*protocol/.test(text)) errors.push('Falta def run(protocol...).');
    if (text && !/apiLevel/.test(text)) errors.push('Falta apiLevel en metadata.');
    const pairs = [['(', ')'], ['[', ']'], ['{', '}']];
    pairs.forEach(([open, close]) => {
      const delta = countChar(text, open) - countChar(text, close);
      if (delta !== 0) errors.push(`Balance ${open}${close}: ${delta > 0 ? 'faltan cierres' : 'sobran cierres'}.`);
    });
    return { ok: errors.length === 0, errors };
  }

  function countChar(text, char) {
    let total = 0;
    for (const current of String(text || '')) if (current === char) total++;
    return total;
  }

  function buildCostEstimate(ctx) {
    const ce = ctx.compilation?.cost_estimate || null;
    if (ce) {
      return {
        source: ctx.fresh ? 'compiled' : 'cached',
        totalBp: Number(ce.total_bp || 0),
        totalUsd: Number.isFinite(Number(ce.total_cost_usd)) ? Number(ce.total_cost_usd) : null,
        providers: (ce.providers || []).map(p => ({
          provider: p.provider || p.name || 'Provider',
          product: p.product || 'DNA synthesis',
          price: Number(p.total_price ?? p.price ?? 0),
          days: p.turnaround_days ?? p.turnaround ?? '',
        })),
      };
    }

    const seq = (ctx.snapshot?.inlineSequences || []).join('');
    if (seq && window.SynthProviders?.estimatePricing) {
      const priced = window.SynthProviders.estimatePricing(seq);
      const providers = (priced?.quotes || []).map(q => ({
        provider: q.provider || 'Provider',
        product: q.product || q.type || 'DNA',
        price: parseFloat(q.price || q.total || 0) || 0,
        days: q.turnaround || q.days || '',
      }));
      return { source: 'live seq', totalBp: seq.length, totalUsd: providers[0]?.price ?? null, providers };
    }

    return { source: 'live estimate', totalBp: ctx.snapshot?.estimatedBp || 0, totalUsd: null, providers: [] };
  }

  function renderProviderTable(providers = []) {
    return `<table class="co-mini-table"><thead><tr><th>Provider</th><th>Total</th></tr></thead><tbody>${providers.slice(0, 8).map(p => `<tr><td>${escHTML(p.provider)}<br><span style="color:#8b949e;">${escHTML(p.product || '')} ${escHTML(p.days || '')}</span></td><td>$${Number(p.price || 0).toFixed(2)}</td></tr>`).join('')}</tbody></table>`;
  }

  function countProtocolSteps(text) {
    if (!text) return 0;
    const matches = String(text).match(/^\s*(?:\d+\.|[-*])\s+/gm) || [];
    return matches.length;
  }

  function renderProtocolHandoff(ctx) {
    const parts = ctx.snapshot?.partEntries || [];
    const rows = [
      ['Design', ctx.fileName],
      ['Host', ctx.snapshot?.organisms?.[0] || 'pending'],
      ['Biosafety', ctx.snapshot?.biosafetyLevels?.[0] || 'pending'],
      ['Parts', String(parts.length)],
    ];
    return `<table class="co-mini-table"><tbody>${rows.map(([k, v]) => `<tr><th>${escHTML(k)}</th><td>${escHTML(v)}</td></tr>`).join('')}</tbody></table>`;
  }

  function renderFindings(ctx, bundle) {
    const findings = [];
    (ctx.snapshot?.diagnostics || []).slice(0, 5).forEach(d => findings.push(`${d.severity.toUpperCase()} L${d.line}: ${d.message}`));
    (bundle.mir_analysis?.ownership_violations || []).slice(0, 3).forEach(item => findings.push(`MIR ownership: ${item}`));
    (bundle.mir_analysis?.crosstalk_warnings || []).slice(0, 3).forEach(item => findings.push(`MIR crosstalk: ${item}`));
    (ctx.compilation?.semantic_warnings || []).slice(0, 3).forEach(item => findings.push(`Semantic: ${item}`));
    if (!findings.length) return emptyState('Sin hallazgos activos; el analisis live y la compilacion no reportan bloqueos.');
    return `<div class="co-jump-list">${findings.map(item => `<div class="co-status-line"><strong>${escHTML(item.split(':')[0])}</strong>: ${escHTML(item.split(':').slice(1).join(':').trim())}</div>`).join('')}</div>`;
  }

  function bindOperationalCommands(root) {
    root.querySelectorAll('[data-co-cmd]').forEach(btn => {
      if (btn.dataset.coBound === '1') return;
      btn.dataset.coBound = '1';
      btn.addEventListener('click', async event => {
        event.preventDefault();
        await runOperationalCommand(btn.dataset.coCmd, btn.dataset);
      });
    });
  }

  async function runOperationalCommand(cmd, data = {}) {
    try {
      if (cmd === 'jump-pre') return scrollPreToLine(data.pre, Number(data.line || 1));
      if (cmd === 'recompile') return triggerCompile();
      if (cmd === 'open-terminal') return document.querySelector('.bottom-tab[data-tab="terminal"]')?.click();
      if (cmd === 'echo-llvm') return echoToTerminal('LLVM IR', readPre('llvm-ir-content'));
      if (cmd === 'copy-llvm') return copyText(readPre('llvm-ir-content'), 'LLVM IR');
      if (cmd === 'open-sbol') return openSBOLVisual();
      if (cmd === 'send-simulator') return sendToSimulator(readPre('sbml-content'));
      if (cmd === 'copy-sbol') return copyText(readPre('sbol-content'), 'SBOL');
      if (cmd === 'copy-sbml') return copyText(readPre('sbml-content'), 'SBML');
      if (cmd === 'open-ot2') return openOpentronsPanel();
      if (cmd === 'generate-ot2') return generateOpentronsFromActiveDesign();
      if (cmd === 'validate-ot2') return logOpentronsValidation();
      if (cmd === 'upload-ot2') return uploadProtocolToOT2(readPre('opentrons-content'));
      if (cmd === 'export-cost') return exportCostCsv();
      if (cmd === 'copy-cost') return copyCostSummary();
      if (cmd === 'quote') return openSynthProviders();
      if (cmd === 'order-sheet') return exportFragmentOrder();
      if (cmd === 'fragment-screen') return exportFragmentScreen();
      if (cmd === 'lab-cost') return applyLabRunMetric('Cost estimate', costSummaryText());
      if (cmd === 'copy-protocol') return copyProtocolMarkdown();
      if (cmd === 'save-protocol') return saveProtocolMarkdown();
      if (cmd === 'protocol-to-ot2') return sendProtocolToOT2();
      if (cmd === 'lab-protocol') return applyLabRunProtocolStep();
      if (cmd === 'open-problems') return document.querySelector('.bottom-tab[data-tab="problems"]')?.click();
      if (cmd === 'copy-analysis') return copyAnalysisJson();
      if (cmd === 'save-analysis') return saveAnalysisJson();
      if (cmd === 'capture-analysis') return applyLabRunCapture('Analysis', JSON.stringify(getAnalysisBundle(), null, 2));
    } catch (err) {
      logSafe(`✗ Comando ${cmd} fallo: ${err?.message || err}`, 'error');
    }
  }

  function scrollPreToLine(preId, line) {
    const pre = document.getElementById(preId);
    if (!pre) return;
    const computed = window.getComputedStyle(pre);
    const lineHeight = parseFloat(computed.lineHeight) || 16;
    pre.scrollTop = Math.max(0, (Math.max(1, line) - 3) * lineHeight);
    pre.animate?.([{ outlineColor: '#58a6ff' }, { outlineColor: 'transparent' }], { duration: 650 });
  }

  function generateOpentronsFromActiveDesign() {
    const OT = window.OpentronsEngine;
    const ctx = getWorkbenchContext();
    if (!OT?.generateProtocol) { logSafe('✗ OpentronsEngine no disponible', 'error'); return; }
    const parts = (ctx.snapshot?.partEntries || []).map(p => p.name || p.role).filter(Boolean);
    const code = OT.generateProtocol({
      type: 'golden_gate',
      name: `${ctx.snapshot?.blocks?.[0]?.name || ctx.fileName || 'SynBio'} OT-2`,
      description: `Generated from ${ctx.fileName}`,
      params: { parts: parts.length ? parts : ['Promoter', 'RBS', 'CDS', 'Terminator'] },
    });
    const target = document.getElementById('opentrons-content');
    if (target) target.textContent = code;
    logSafe(`✓ OT-2 generado (${countLines(code)} lineas)`, 'success');
    window.CompilerOutputs?.refresh?.();
    window.dispatchEvent(new CustomEvent('synbio:compile-updated', { detail: { live: true, opentrons: true } }));
  }

  function logOpentronsValidation() {
    const result = validateOpentronsCode(readPre('opentrons-content'));
    if (result.ok) logSafe('✓ Protocolo OT-2 validado: estructura Python/API correcta', 'success');
    else result.errors.forEach(error => logSafe(`✗ OT-2: ${error}`, 'error'));
  }

  function costSummaryText() {
    const ctx = getWorkbenchContext();
    const estimate = buildCostEstimate(ctx);
    return `DNA ${estimate.totalBp} bp; total ${estimate.totalUsd == null ? 'pending' : `$${estimate.totalUsd.toFixed(2)}`}; providers ${estimate.providers.length}; source ${estimate.source}`;
  }

  async function applyLabRunMetric(name, summary) {
    const LRC = window.LabRunCenter;
    if (!LRC?.applyToolAction) { logSafe('ℹ Lab Run Center no disponible', 'warning'); return; }
    const result = await LRC.applyToolAction('metric', { toolName: name, metricName: name, metricValue: summary, summary });
    logSafe(result?.ok ? `✓ ${result.message}` : `✗ ${result?.error || 'No aplicado al Lab Run'}`, result?.ok ? 'success' : 'error');
  }

  async function applyLabRunCapture(name, summary) {
    const LRC = window.LabRunCenter;
    if (!LRC?.applyToolAction) { logSafe('ℹ Lab Run Center no disponible', 'warning'); return; }
    const result = await LRC.applyToolAction('capture-output', { toolName: name, summary });
    logSafe(result?.ok ? `✓ ${result.message}` : `✗ ${result?.error || 'No capturado'}`, result?.ok ? 'success' : 'error');
  }

  async function applyLabRunProtocolStep() {
    const LRC = window.LabRunCenter;
    if (!LRC?.applyToolAction) { logSafe('ℹ Lab Run Center no disponible', 'warning'); return; }
    const ctx = getWorkbenchContext();
    const result = await LRC.applyToolAction('protocol-step', {
      toolName: 'Protocol',
      stepText: `Ejecutar protocolo de ${ctx.fileName}`,
      instrument: 'manual/OT-2',
      durationMin: 45,
      summary: ctx.compilation?.protocol || readPanelText('protocol-content'),
    });
    logSafe(result?.ok ? `✓ ${result.message}` : `✗ ${result?.error || 'No aplicado al Lab Run'}`, result?.ok ? 'success' : 'error');
  }

  function logSafe(msg, level = 'info') {
    const logger = window._synbioLog || console.log;
    try { logger(msg, level); } catch { console.log(msg); }
  }

  /* ───────────────────────── Action handlers ───────────────────────── */
  async function copyText(text, label) {
    if (!text || !String(text).trim()) {
      logSafe(`⚠ ${label}: nada que copiar`, 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      logSafe(`✓ ${label} copiado al portapapeles (${formatBytes(text.length)})`, 'success');
    } catch (err) {
      logSafe(`✗ Copia falló: ${err.message}`, 'error');
    }
  }

  async function saveAs(text, defaultName, filters) {
    if (!text || !String(text).trim()) {
      logSafe('⚠ Nada que guardar — compila primero', 'warning');
      return;
    }
    if (!window.synbio?.showSaveDialog || !window.synbio?.writeFile) {
      if (window.SynBioBrowserImport?.downloadText) {
        window.SynBioBrowserImport.downloadText(defaultName, text, 'text/plain;charset=utf-8');
        logSafe(`✓ Descargado como ${defaultName}`, 'success');
        return;
      }
      logSafe('✗ API de guardado no disponible', 'error');
      return;
    }
    const result = await window.synbio.showSaveDialog({
      title: `Guardar ${defaultName}`,
      defaultPath: defaultName,
      filters: filters || [{ name: 'Text', extensions: ['txt'] }],
    });
    if (result.canceled || !result.filePath) return;
    const write = await window.synbio.writeFile(result.filePath, text);
    if (write?.success) {
      logSafe(`✓ Guardado en ${result.filePath}`, 'success');
    } else {
      logSafe(`✗ Error guardando: ${write?.error || 'desconocido'}`, 'error');
    }
  }

  function triggerCompile() {
    const bridge = window._synbioAPI;
    if (typeof bridge?.simulateCompile === 'function') {
      bridge.simulateCompile();
      return;
    }
    const compileBtn = document.querySelector('[data-action="compile"], #btnCompile, [data-cmd="compile"]');
    if (compileBtn) compileBtn.click();
    else logSafe('ℹ Usa el botón Compilar para regenerar las salidas', 'info');
  }

  function echoToTerminal(label, text) {
    const term = window.SynBioTerminal;
    if (!term) {
      logSafe('✗ Terminal no inicializada', 'error');
      return;
    }
    if (!text || !String(text).trim()) {
      logSafe('⚠ Nada que enviar al terminal', 'warning');
      return;
    }
    const lines = String(text).split(/\r?\n/).slice(0, 120);
    const payload = [`── ${label} (${lines.length} lines, truncated) ──`, ...lines, '── end ──'].join('\r\n');
    if (typeof term.writeToActive === 'function') {
      term.writeToActive(`\x1b[35m${payload}\x1b[0m\r\n`);
    } else {
      const active = term.getActiveTerminal?.();
      if (active?.term?.writeln) {
        payload.split('\r\n').forEach(line => active.term.writeln(line));
      } else {
        logSafe('✗ No hay terminal activa', 'error');
        return;
      }
    }
    // Switch to terminal tab so the user sees the output
    document.querySelector('.bottom-tab[data-tab="terminal"]')?.click();
  }

  function openSBOLVisual() {
    // SBOLVisual renders into the circuit canvas via initAutoGeneration.
    // The best real surface is the Canvas view, which hosts the SBOL
    // auto-generated diagram for the active BioScript.
    const api = window._synbioAPI;
    if (api?.switchToCanvasView) { api.switchToCanvasView(); logSafe('✓ SBOL Visual (Canvas) abierto', 'success'); return; }
    document.querySelector('.activity-icon[data-panel="simulation"]')?.click();
    logSafe('ℹ SBOL Visual se auto-genera en el Canvas y en el mini-diagrama del panel de Simulación', 'info');
  }

  function sendToSimulator(sbmlText) {
    const SBMLio = window.SBMLio;
    if (sbmlText && SBMLio?.importSBMLToSimAdvanced) {
      try {
        const res = SBMLio.importSBMLToSimAdvanced(sbmlText);
        if (res?.success) {
          logSafe(`✓ SBML importado al motor de simulación (${res.model?.species?.length || 0} species, ${res.model?.reactions?.length || 0} reactions)`, 'success');
        } else {
          logSafe(`✗ SBML no importado: ${res?.error || 'error desconocido'}`, 'error');
        }
      } catch (err) { logSafe(`✗ SBML no importado: ${err.message}`, 'error'); }
    } else if (!SBMLio) {
      logSafe('ℹ Motor SBMLio no cargado', 'warning');
    }
    if (window.ToolPanels?.open) window.ToolPanels.open('ODE Solver');
    document.querySelector('.bottom-tab[data-tab="analysis"]')?.click();
  }

  function openOpentronsPanel() {
    const OT = window.OpentronsEngine;
    if (OT?.show) OT.show();
    else if (OT?.toggle) OT.toggle();
    else if (window.ToolPanels?.open) window.ToolPanels.open('Opentrons Control');
    else logSafe('ℹ Opentrons panel no disponible', 'info');
  }

  async function uploadProtocolToOT2(text) {
    const OT = window.OpentronsEngine;
    if (!text || !String(text).trim()) { logSafe('⚠ Protocolo vacío', 'warning'); return; }
    if (OT?.uploadProtocol) {
      try {
        const res = await OT.uploadProtocol(text, 'synbio_studio_protocol.py');
        if (res && res.success !== false) {
          logSafe(`✓ Protocolo subido al OT-2 (${res.data?.id || res.data?.data?.id || res.protocolId || 'ok'})`, 'success');
        } else {
          logSafe(`✗ Subida falló: ${res?.error || 'robot no conectado — conecta el OT-2 primero'}`, 'error');
          if (OT?.show) OT.show();
          else if (OT?.toggle) OT.toggle();
        }
      } catch (err) {
        logSafe(`✗ Subida falló: ${err.message}`, 'error');
      }
      return;
    }
    if (OT?.show) OT.show();
    else if (OT?.toggle) OT.toggle();
    logSafe('ℹ Abre el panel OT-2 y conéctate al robot para subir el protocolo', 'info');
  }

  function fragmentOrderCore() {
    if (typeof FragmentOrderSheet !== 'undefined') return FragmentOrderSheet;
    if (typeof globalThis !== 'undefined' && globalThis.FragmentOrderSheet) return globalThis.FragmentOrderSheet;
    return null;
  }

  function fragmentScreenCore() {
    if (typeof FragmentBiosafetyScreen !== 'undefined') return FragmentBiosafetyScreen;
    if (typeof globalThis !== 'undefined' && globalThis.FragmentBiosafetyScreen) return globalThis.FragmentBiosafetyScreen;
    return null;
  }

  async function exportFragmentOrder() {
    const core = fragmentOrderCore();
    if (!core || typeof core.build !== 'function') {
      logSafe('✗ Hoja de pedido no disponible', 'error');
      return;
    }
    const ctx = getWorkbenchContext();
    const source = ctx.source || '';
    let sheet = null;
    if (/^\s*synthesis\s*\{/m.test(source) && typeof core.evaluateSource === 'function') {
      sheet = core.evaluateSource(source);
    }
    if (!sheet) {
      const seq = ((ctx.snapshot && ctx.snapshot.inlineSequences) || []).join('')
        || String(source).replace(/[^ACGT]/gi, '');
      sheet = core.build({ sequence: seq, method: 'gibson' });
    }
    const target = document.getElementById('cost-content');
    if (target) {
      const status = sheet.valid ? 'Pedido válido' : 'Pedido NO válido';
      const notes = (sheet.diagnostics || []).map((item) => item.message).join('\n');
      target.textContent = `${status}\n\n${sheet.junctionMap || ''}\n\n${notes}\n\n${sheet.csv || ''}`;
    }
    const files = sheet.files || [];
    for (const file of files) {
      const csv = /\.csv$/i.test(file.filename);
      const withheld = /\.withheld\.txt$/i.test(file.filename);
      await saveAs(file.content, file.filename, csv
        ? [{ name: 'CSV', extensions: ['csv'] }, { name: 'Text', extensions: ['txt'] }]
        : withheld
          ? [{ name: 'Text', extensions: ['txt'] }]
          : [{ name: 'SBOL3', extensions: ['xml', 'sbol'] }, { name: 'Text', extensions: ['txt'] }]);
    }
    if (!sheet.valid) {
      const blocking = (sheet.diagnostics || []).filter((item) => item.severity === 'error').map((item) => item.message).join(' ');
      logSafe(`✗ Hoja de pedido no válida. ${blocking}`, 'error');
      return;
    }
    logSafe(`✓ Hoja de pedido: ${sheet.rows.length} fragmentos`, 'success');
  }

  async function exportFragmentScreen() {
    const core = fragmentScreenCore();
    if (!core || typeof core.build !== 'function') {
      logSafe('✗ Cribado de fragmentos no disponible', 'error');
      return;
    }
    const ctx = getWorkbenchContext();
    const source = ctx.source || '';
    let report = null;
    if (/^\s*synthesis\s*\{/m.test(source) && typeof core.evaluateSource === 'function') {
      report = core.evaluateSource(source);
    }
    if (!report) {
      const seq = ((ctx.snapshot && ctx.snapshot.inlineSequences) || []).join('')
        || String(source).replace(/[^ACGT]/gi, '');
      report = core.build({ sequence: seq, method: 'gibson' });
    }
    const target = document.getElementById('cost-content');
    if (target) target.textContent = report.text || '';
    const files = report.files || [];
    for (const file of files) {
      const json = /\.json$/i.test(file.filename);
      const csv = /\.csv$/i.test(file.filename);
      await saveAs(file.content, file.filename, json
        ? [{ name: 'JSON', extensions: ['json'] }, { name: 'Text', extensions: ['txt'] }]
        : csv
          ? [{ name: 'CSV', extensions: ['csv'] }, { name: 'Text', extensions: ['txt'] }]
          : [{ name: 'Text', extensions: ['txt'] }]);
    }
    if (!report.cleared) {
      const blocking = (report.diagnostics || []).filter((item) => item.severity === 'error').map((item) => item.message).join(' ');
      logSafe(`✗ Cribado de fragmentos no es una autorización. ${blocking}`, 'error');
      return;
    }
    logSafe(`✓ Cribado de fragmentos: ${report.fragments.length} fragmentos`, 'success');
  }

  function exportCostCsv() {
    const ce = window._synbioState?.lastCompilation?.cost_estimate;
    const estimate = ce ? null : buildCostEstimate(getWorkbenchContext());
    if (!ce && (!estimate.providers.length && !estimate.totalBp)) { logSafe('⚠ No hay estimación de coste — compila primero', 'warning'); return; }
    const rows = [['provider', 'price_per_bp_usd', 'total_price_usd', 'turnaround_days', 'complexity_surcharge_usd']];
    if (ce) (ce.providers || []).forEach(p => {
      rows.push([
        p.provider || '',
        (p.price_per_bp ?? 0).toFixed(4),
        (p.total_price ?? 0).toFixed(2),
        String(p.turnaround_days ?? ''),
        (p.complexity_surcharge ?? 0).toFixed(2),
      ]);
    });
    else (estimate.providers || []).forEach(p => rows.push([p.provider || '', '', (p.price || 0).toFixed(2), String(p.days || ''), '']));
    if (ce?.per_circuit?.length) {
      rows.push([]);
      rows.push(['circuit', 'total_bp', 'num_parts', 'synthesis_cost_usd', 'assembly_cost_usd']);
      ce.per_circuit.forEach(c => rows.push([
        c.name || '',
        String(c.total_bp ?? 0),
        String(c.num_parts ?? 0),
        (c.synthesis_cost ?? 0).toFixed(2),
        (c.assembly_cost ?? 0).toFixed(2),
      ]));
    }
    const csv = rows.map(r => r.map(cell => {
      const s = String(cell);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(',')).join('\n');
    saveAs(csv, 'cost_estimate.csv', [
      { name: 'CSV', extensions: ['csv'] },
      { name: 'Text', extensions: ['txt'] },
    ]);
  }

  async function copyCostSummary() {
    const ce = window._synbioState?.lastCompilation?.cost_estimate;
    if (!ce) { await copyText(costSummaryText(), 'Cost summary'); return; }
    const lines = [
      `SynBio Studio — Cost estimate`,
      `Total DNA: ${(ce.total_bp || 0).toLocaleString()} bp`,
      `Total cost: $${(ce.total_cost_usd || 0).toFixed(2)}`,
      `Assembly:   $${(ce.assembly_cost || 0).toFixed(2)}`,
      `Providers (${(ce.providers || []).length}):`,
      ...(ce.providers || []).map(p =>
        `  • ${p.provider}: $${(p.total_price || 0).toFixed(2)} (${p.turnaround_days}d, $${(p.price_per_bp || 0).toFixed(4)}/bp)`),
    ];
    await copyText(lines.join('\n'), 'Cost summary');
  }

  function openSynthProviders() {
    // The real quoting UI is the '💰 Cotizar Síntesis DNA' tool panel, which
    // uses window.SynthProviders under the hood. ToolPanels.open does label
    // lookup; we also fall back to the Cost bottom tab which already shows
    // the structured quote table from the last compilation.
    document.querySelector('.bottom-tab[data-tab="cost"]')?.click();
    const TP = window.ToolPanels;
    if (TP?.open) {
      try {
        TP.open('💰 Cotizar Síntesis DNA');
        logSafe('✓ Panel de cotización abierto', 'success');
        return;
      } catch (_) {}
    }
    logSafe('ℹ Usa la pestaña COST para la cotización por proveedor', 'info');
  }

  /* ───────────────────────── Protocol / Analysis actions ───────────────────────── */
  function getProtocolMarkdown() {
    const comp = window._synbioState?.lastCompilation;
    return comp?.protocol || readPanelText('protocol-content') || '';
  }
  async function copyProtocolMarkdown() {
    const md = getProtocolMarkdown();
    if (!md) { logSafe('⚠ No hay protocolo — compila primero', 'warning'); return; }
    await copyText(md, 'Protocol Markdown');
  }
  async function saveProtocolMarkdown() {
    const md = getProtocolMarkdown();
    await saveAs(md, 'lab_protocol.md', [
      { name: 'Markdown', extensions: ['md', 'markdown'] },
      { name: 'Text',     extensions: ['txt'] },
    ]);
  }
  async function sendProtocolToOT2() {
    // Try the compiled OpenTrons Python; fall back to the generator if needed
    const otCode = readPre('opentrons-content');
    if (hasRealContent(otCode)) {
      await uploadProtocolToOT2(otCode);
      return;
    }
    const OT = window.OpentronsEngine;
    if (OT?.generateProtocol) {
      try {
        const state = window._synbioState || {};
        const circuitMd = state.lastCompilation?.protocol || '';
        const generated = OT.generateProtocol(circuitMd, 'basic');
        if (generated) await uploadProtocolToOT2(generated);
        return;
      } catch (err) { logSafe(`✗ Generación falló: ${err.message}`, 'error'); }
    }
    logSafe('ℹ Compila primero para derivar el protocolo OT-2', 'info');
  }

  function getAnalysisBundle() {
    const comp = window._synbioState?.lastCompilation || {};
    const ctx = getWorkbenchContext();
    const bundle = {};
    if (comp.mir_analysis)        bundle.mir_analysis        = comp.mir_analysis;
    if (comp.optimization_report) bundle.optimization_report = comp.optimization_report;
    if (comp.semantic_warnings?.length) bundle.semantic_warnings = comp.semantic_warnings;
    if (ctx.snapshot?.diagnostics?.length) bundle.live_diagnostics = ctx.snapshot.diagnostics;
    if (ctx.snapshot) {
      bundle.live_summary = {
        file: ctx.fileName,
        circuits: ctx.snapshot.circuits || 0,
        parts: ctx.snapshot.partEntries?.length || 0,
        estimated_bp: ctx.snapshot.estimatedBp || 0,
        errors: ctx.snapshot.diagnosticSummary?.errors || 0,
        warnings: ctx.snapshot.diagnosticSummary?.warnings || 0,
      };
    }
    return bundle;
  }
  async function copyAnalysisJson() {
    const b = getAnalysisBundle();
    if (!Object.keys(b).length) { logSafe('⚠ No hay análisis — compila primero', 'warning'); return; }
    await copyText(JSON.stringify(b, null, 2), 'MIR / Optimization JSON');
  }
  async function saveAnalysisJson() {
    const b = getAnalysisBundle();
    await saveAs(JSON.stringify(b, null, 2), 'analysis_report.json', [
      { name: 'JSON', extensions: ['json'] },
      { name: 'Text', extensions: ['txt'] },
    ]);
  }

  /* ───────────────────────── Public refresh hook ───────────────────────── */
  function refresh() {
    Object.entries(PANES).forEach(([paneId, cfg]) => {
      const toolbar = document.querySelector(`#pane-${paneId} > .co-toolbar`);
      if (toolbar) updateToolbarState(paneId, cfg, toolbar);
      renderOperationalPane(paneId);
    });
  }

  function init() {
    injectStyles();
    Object.entries(PANES).forEach(([paneId, cfg]) => buildToolbar(paneId, cfg));
    refresh();
    // Observe lastCompilation changes cheaply via custom event
    window.addEventListener('synbio:compile-updated', refresh);
  }

  window.CompilerOutputs = { init, refresh };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
