/* ============================================================================
   SynBio Studio - Bottom Panel Workbench Engine

   Turns the lower panel into an operational control surface for the active
   BioScript: design context, quality gate, compiler artifacts and lab handoff.
   ============================================================================ */
(function () {
  'use strict';

  const ARTIFACTS = [
    { tab: 'llvm-ir', id: 'llvm-ir-content', label: 'LLVM' },
    { tab: 'sbol-sbml', id: 'sbol-content', label: 'SBOL' },
    { tab: 'sbol-sbml', id: 'sbml-content', label: 'SBML' },
    { tab: 'opentrons', id: 'opentrons-content', label: 'OT-2' },
    { tab: 'cost', id: 'cost-content', label: 'Coste' },
    { tab: 'protocol', id: 'protocol-content', label: 'Protocolo' },
    { tab: 'analysis', id: 'analysis-content', label: 'Analisis' },
  ];

  const TAB_TIPS = {
    output: 'Bitacora viva de decisiones, compilacion y eventos del diseno.',
    problems: 'Compuerta de calidad: errores, warnings y saltos al editor.',
    terminal: 'Bio CLI contextual para build, validacion, busqueda y ordenes.',
    ports: 'Servicios locales, IPC y puertos que sostienen el trabajo cientifico.',
    'llvm-ir': 'Prueba compilable del BioScript y puente a optimizacion.',
    'sbol-sbml': 'Intercambio estandar para simulacion, SBOL Visual y SBML.',
    opentrons: 'Handoff robotico OT-2 derivado del diseno activo.',
    cost: 'Estimacion de sintesis y matriz de proveedores.',
    protocol: 'Protocolo experimental generado desde el BioScript.',
    analysis: 'MIR, optimizacion, hallazgos y decision tecnica.',
  };

  const SERVICE_DEFINITIONS = [
    {
      id: 'python-engine',
      label: 'Python Engine',
      lane: 'ML, FBA, SSA, BLAST',
      group: 'Modelos y analitica',
      impact: 'Sin este servicio se degradan ML, FBA, BLAST local y prediccion estructural.',
      port: '127.0.0.1:8765',
      endpoint: 'http://127.0.0.1:8765/health',
      command: 'python ../python-engine/server.py --host 127.0.0.1 --port 8765',
      docs: 'http://127.0.0.1:8765/docs',
      kind: 'health',
    },
    {
      id: 'lsp',
      label: 'BioScript LSP',
      lane: 'diagnosticos, simbolos',
      group: 'Edicion y calidad',
      impact: 'Gobierna diagnosticos semanticos, saltos de simbolos y feedback de editor.',
      port: 'stdio',
      command: 'cargo build --release',
      kind: 'lsp',
    },
    {
      id: 'terminal-pty',
      label: 'Terminal Bridge',
      lane: 'PTY, shell, fallback',
      group: 'Runtime local',
      impact: 'Conecta la terminal integrada con shells, Bio CLI y comandos reproducibles.',
      port: 'ipc',
      command: 'synbio env info',
      kind: 'pty',
    },
    {
      id: 'compiler-pipeline',
      label: 'Compiler Pipeline',
      lane: 'LLVM, SBOL, protocolo',
      group: 'Compilacion',
      impact: 'Genera artefactos exportables desde el BioScript activo.',
      port: 'ipc',
      command: 'synbio build active.bio --target all',
      kind: 'compiler',
    },
    {
      id: 'build-system',
      label: 'Build System',
      lane: 'stages, artefactos',
      group: 'Automatizacion',
      impact: 'Ordena stages, artefactos y seguimiento de build dentro del renderer.',
      port: 'renderer',
      command: 'synbio build active.bio --target all --verbose',
      kind: 'build',
    },
    {
      id: 'opentrons-handoff',
      label: 'OT-2 Handoff',
      lane: 'robot protocol',
      group: 'Laboratorio',
      impact: 'Bloquea la entrega robotica si no existe protocolo OT-2 generado.',
      port: 'artifact',
      command: 'synbio export active.bio --format opentrons',
      kind: 'artifact',
      artifactId: 'opentrons-content',
    },
  ];

  let refreshTimer = null;
  let isRefreshing = false;
  let servicesTimer = null;
  let servicesRefreshing = false;
  const serviceState = new Map();

  function init() {
    injectStyles();
    enhanceTabTitles();
    bindActions();
    observeBottomPanel();
    refreshServices();
    refresh();

    window.addEventListener('editor-content-change', scheduleRefresh);
    window.addEventListener('synbio:compile-updated', scheduleRefresh);
    window.addEventListener('resize', scheduleRefresh);
    setInterval(refresh, 2200);
    servicesTimer = setInterval(refreshServices, 5200);
  }

  function injectStyles() {
    if (document.getElementById('bottomPanelWorkbenchStyles')) return;
    const style = document.createElement('style');
    style.id = 'bottomPanelWorkbenchStyles';
    style.textContent = `
      #bottomPanel.bpw-enhanced {
        min-height: clamp(88px, 18vh, 280px);
      }
      html[data-viewport-height='tiny'] #bottomPanel.bpw-enhanced,
      html[data-display-height='short'] #bottomPanel.bpw-enhanced {
        min-height: 88px;
      }
      html[data-viewport-width='micro'] .bpw-bar,
      html[data-viewport-width='narrow'] .bpw-bar,
      html[data-orientation='portrait'] .bpw-bar {
        grid-template-columns: 1fr;
      }
      html[data-viewport-width='micro'] .bpw-flow,
      html[data-viewport-width='narrow'] .bpw-flow {
        grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
      }
      #bottomPanel.bpw-enhanced .bottom-content {
        padding: 0;
      }
      #bottomPanel.bpw-enhanced .bottom-pane {
        height: 100%; min-height: 0; overflow: auto; box-sizing: border-box;
      }
      #bottomPanel.bpw-enhanced #pane-output,
      #bottomPanel.bpw-enhanced #pane-problems,
      #bottomPanel.bpw-enhanced #pane-ports {
        padding: 10px 12px;
      }
      #bottomPanel.bpw-enhanced #pane-terminal {
        overflow: hidden;
      }
      .bpw-bar {
        display: grid; grid-template-columns: minmax(220px, 1.1fr) minmax(360px, 2fr) auto;
        gap: 10px; align-items: center;
        min-height: 46px; padding: 7px 12px;
        border-bottom: 1px solid #30363d;
        background: linear-gradient(180deg, #111820 0%, #0d1117 100%);
        box-sizing: border-box;
      }
      .bpw-context { min-width: 0; display: grid; gap: 2px; }
      .bpw-kicker { color: #79c0ff; font-size: 9px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; }
      .bpw-context strong { color: #f0f6fc; font-size: 13px; line-height: 1.2; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-context .bpw-detail { color: #8b949e; font-size: 11px; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-flow { display: grid; grid-template-columns: repeat(auto-fit, minmax(86px, 1fr)); gap: 6px; min-width: 0; }
      .bpw-step {
        display: grid; grid-template-columns: auto 1fr; column-gap: 7px; row-gap: 1px; align-items: center;
        min-width: 0; padding: 6px 8px; border: 1px solid #30363d; border-radius: 6px;
        background: #0f141b; color: #c9d1d9; cursor: pointer; text-align: left;
      }
      .bpw-step:hover { border-color: #58a6ff; background: #121a24; color: #f0f6fc; }
      .bpw-step-dot { width: 8px; height: 8px; border-radius: 50%; background: #484f58; grid-row: 1 / span 2; }
      .bpw-step-label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-step-meta { font-size: 10px; color: #8b949e; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-step[data-state="ok"] .bpw-step-dot { background: #3fb950; box-shadow: 0 0 8px rgba(63,185,80,.35); }
      .bpw-step[data-state="warn"] .bpw-step-dot { background: #d29922; box-shadow: 0 0 8px rgba(210,153,34,.35); }
      .bpw-step[data-state="danger"] .bpw-step-dot { background: #f85149; box-shadow: 0 0 8px rgba(248,81,73,.35); }
      .bpw-step[data-state="idle"] { opacity: .78; }
      .bpw-actions { display: flex; align-items: center; gap: 6px; justify-content: flex-end; }
      .bpw-readiness-line { display: grid; grid-template-columns: minmax(82px, auto) 1fr auto; gap: 7px; align-items: center; margin-top: 5px; }
      .bpw-readiness-chip { border: 1px solid #30363d; border-radius: 999px; padding: 3px 7px; color: #c9d1d9; background: #0d1117; font-size: 10px; font-weight: 800; white-space: nowrap; }
      .bpw-readiness-chip.ok { border-color: rgba(63,185,80,.4); color: #7ee787; background: rgba(63,185,80,.09); }
      .bpw-readiness-chip.warn { border-color: rgba(210,153,34,.4); color: #ffd166; background: rgba(210,153,34,.09); }
      .bpw-readiness-chip.danger { border-color: rgba(248,81,73,.42); color: #ffa198; background: rgba(248,81,73,.08); }
      .bpw-meter { height: 7px; border: 1px solid #30363d; border-radius: 999px; background: #070b10; overflow: hidden; min-width: 72px; }
      .bpw-meter-fill { height: 100%; width: var(--bpw-meter, 0%); background: linear-gradient(90deg, #f85149, #d29922 45%, #3fb950); }
      .bpw-score { color: #8b949e; font-size: 10px; font-weight: 800; white-space: nowrap; }
      .bpw-btn {
        border: 1px solid #30363d; background: #21262d; color: #c9d1d9; border-radius: 6px;
        padding: 6px 10px; font-size: 11px; font-weight: 800; cursor: pointer; white-space: nowrap;
      }
      .bpw-btn:hover { border-color: #58a6ff; color: #f0f6fc; background: #263242; }
      .bpw-btn.primary { background: #238636; border-color: #2ea043; color: #fff; }
      .bpw-btn.primary:hover { background: #2ea043; }
      .bpw-btn.ghost { background: transparent; }
      .bpw-pane-card, .bpw-terminal-strip {
        border: 1px solid #30363d; border-radius: 6px; background: #0f141b; color: #c9d1d9;
        margin-bottom: 8px; overflow: hidden; font-family: 'Segoe UI', system-ui, sans-serif;
      }
      .bpw-pane-card {
        position: sticky; top: 0; z-index: 5; box-shadow: 0 10px 18px rgba(0,0,0,.22);
      }
      #bottomPanel.bpw-enhanced #output-live-summary {
        position: relative !important; top: auto !important;
      }
      .bpw-card-head {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 8px 10px; border-bottom: 1px solid #21262d; background: #111820;
      }
      .bpw-card-head span { color: #79c0ff; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; }
      .bpw-card-head strong { color: #f0f6fc; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-card-body { padding: 9px 10px; display: grid; gap: 8px; }
      .bpw-card-grid { display: grid; grid-template-columns: repeat(4, minmax(82px, 1fr)); gap: 6px; }
      .bpw-stat { border: 1px solid #21262d; border-radius: 5px; background: #0d1117; padding: 7px; min-width: 0; }
      .bpw-stat span { display: block; color: #8b949e; font-size: 10px; line-height: 1.2; }
      .bpw-stat strong { display: block; margin-top: 3px; color: #e6edf3; font-size: 15px; line-height: 1.15; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-status-line { color: #8b949e; font-size: 11px; line-height: 1.45; }
      .bpw-card-actions { display: flex; flex-wrap: wrap; gap: 6px; }
      .bpw-output-board { display: grid; grid-template-columns: minmax(220px, .85fr) minmax(360px, 1.35fr); gap: 8px; align-items: stretch; }
      .bpw-decision-brief, .bpw-event-stream, .bpw-runtime-card, .bpw-port-map {
        border: 1px solid #21262d; border-radius: 6px; background: #0d1117; min-width: 0; overflow: hidden;
      }
      .bpw-panel-title { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 8px; border-bottom: 1px solid #21262d; color: #79c0ff; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .05em; }
      .bpw-panel-title strong { color: #f0f6fc; font-size: 11px; text-transform: none; letter-spacing: 0; }
      .bpw-brief-body { padding: 8px; display: grid; gap: 8px; }
      .bpw-brief-copy { color: #c9d1d9; font-size: 12px; line-height: 1.45; }
      .bpw-action-queue { display: grid; gap: 5px; }
      .bpw-action-item { display: grid; grid-template-columns: auto 1fr auto; gap: 7px; align-items: center; border: 1px solid #21262d; border-radius: 5px; background: #111820; padding: 6px 7px; }
      .bpw-action-mark { width: 8px; height: 8px; border-radius: 50%; background: #58a6ff; }
      .bpw-action-item.warn .bpw-action-mark { background: #d29922; }
      .bpw-action-item.danger .bpw-action-mark { background: #f85149; }
      .bpw-action-item.ok .bpw-action-mark { background: #3fb950; }
      .bpw-action-copy { min-width: 0; display: grid; gap: 1px; }
      .bpw-action-copy strong { color: #f0f6fc; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-action-copy span { color: #8b949e; font-size: 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-event-list { display: grid; gap: 0; max-height: 158px; overflow: auto; }
      .bpw-event-row { display: grid; grid-template-columns: 66px minmax(0, 1fr); gap: 8px; padding: 7px 8px; border-bottom: 1px solid #161b22; align-items: start; }
      .bpw-event-row:last-child { border-bottom: 0; }
      .bpw-event-sev { justify-self: start; border-radius: 999px; padding: 2px 7px; font-size: 9px; font-weight: 900; color: #8b949e; background: #161b22; border: 1px solid #30363d; text-transform: uppercase; }
      .bpw-event-row.error .bpw-event-sev { color: #ffa198; border-color: rgba(248,81,73,.35); background: rgba(248,81,73,.08); }
      .bpw-event-row.warning .bpw-event-sev { color: #ffd166; border-color: rgba(210,153,34,.35); background: rgba(210,153,34,.08); }
      .bpw-event-row.success .bpw-event-sev { color: #7ee787; border-color: rgba(63,185,80,.35); background: rgba(63,185,80,.08); }
      .bpw-event-message { color: #c9d1d9; font-size: 11px; line-height: 1.35; min-width: 0; overflow-wrap: anywhere; }
      .bpw-event-empty { padding: 14px 10px; color: #8b949e; font-size: 12px; line-height: 1.45; }
      #bpwOutputCard .bpw-card-head,
      #bpwOutputCard .bpw-card-grid,
      #bpwOutputCard .bpw-brief-copy { display: none; }
      #bpwOutputCard .bpw-card-body { padding: 8px; gap: 7px; }
      #bpwOutputCard .bpw-panel-title { padding: 5px 7px; }
      #bpwOutputCard .bpw-brief-body { padding: 7px; gap: 6px; }
      #bpwOutputCard .bpw-action-item { padding: 5px 7px; }
      #bpwOutputCard .bpw-action-queue .bpw-action-item:nth-child(n+4) { display: none; }
      #bpwOutputCard .bpw-event-list { max-height: 106px; }
      #bpwOutputCard .bpw-event-row { padding: 5px 7px; grid-template-columns: 58px minmax(0, 1fr); }
      #bpwOutputCard .bpw-card-actions .bpw-btn { padding: 5px 9px; }
      .bpw-terminal-strip {
        flex: 0 0 auto; margin: 0; border-left: 0; border-right: 0; border-radius: 0;
      }
      .bpw-terminal-strip .bpw-card-body {
        grid-template-columns: minmax(180px, .8fr) minmax(220px, 1fr) auto;
        align-items: center; padding: 6px 10px;
      }
      .bpw-command {
        display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font: 11px 'Cascadia Code', Consolas, monospace; color: #dcdcaa; background: #0d1117;
        border: 1px solid #21262d; border-radius: 5px; padding: 5px 7px;
      }
      .bpw-tab-ready { color: #7ee787 !important; }
      .bpw-tab-warn { color: #ffd166 !important; }
      .bpw-tab-danger { color: #ffa198 !important; }
      .bpw-command-deck { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .bpw-ports-shell { display: grid; gap: 8px; }
      .bpw-ports-head {
        display: grid; grid-template-columns: minmax(220px, 1fr) auto; gap: 10px; align-items: center;
        border: 1px solid #30363d; border-radius: 6px; background: #0f141b; padding: 9px 10px;
      }
      .bpw-ports-head strong { display: block; color: #f0f6fc; font-size: 13px; line-height: 1.25; }
      .bpw-ports-head span { display: block; color: #8b949e; font-size: 11px; line-height: 1.35; margin-top: 2px; }
      .bpw-ports-metrics { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
      .bpw-service-table { display: grid; gap: 5px; }
      .bpw-ports-overview { display: grid; grid-template-columns: minmax(260px, .85fr) minmax(420px, 1.35fr); gap: 8px; }
      .bpw-runtime-card { display: grid; align-content: start; }
      .bpw-runtime-body { padding: 9px 10px; display: grid; gap: 8px; }
      .bpw-runtime-mode { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
      .bpw-runtime-detail { color: #8b949e; font-size: 11px; line-height: 1.45; }
      .bpw-port-map { padding-bottom: 8px; }
      .bpw-topology { display: grid; grid-template-columns: repeat(5, minmax(96px, 1fr)); gap: 6px; padding: 8px; }
      .bpw-topology-node { border: 1px solid #30363d; border-radius: 6px; background: #111820; padding: 7px; min-width: 0; position: relative; }
      .bpw-topology-node:after { content: '>'; position: absolute; right: -8px; top: 50%; transform: translateY(-50%); color: #484f58; font-weight: 900; }
      .bpw-topology-node:last-child:after { display: none; }
      .bpw-topology-node strong { display: block; color: #f0f6fc; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-topology-node span { display: block; margin-top: 3px; color: #8b949e; font-size: 10px; line-height: 1.25; }
      .bpw-topology-node.ok { border-color: rgba(63,185,80,.35); }
      .bpw-topology-node.warn { border-color: rgba(210,153,34,.35); }
      .bpw-topology-node.danger { border-color: rgba(248,81,73,.35); }
      .bpw-group-strip { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 8px; }
      .bpw-service-row {
        display: grid; grid-template-columns: minmax(170px, 1.15fr) minmax(120px, .8fr) minmax(94px, .55fr) minmax(160px, 1fr) auto;
        gap: 8px; align-items: center; min-height: 42px; padding: 7px 9px;
        border: 1px solid #30363d; border-radius: 6px; background: #0d1117;
      }
      .bpw-service-main { display: grid; grid-template-columns: auto 1fr; column-gap: 8px; row-gap: 1px; min-width: 0; }
      .bpw-service-led { width: 9px; height: 9px; border-radius: 50%; background: #6e7681; margin-top: 4px; grid-row: 1 / span 2; }
      .bpw-service-row.online .bpw-service-led { background: #3fb950; box-shadow: 0 0 8px rgba(63,185,80,.35); }
      .bpw-service-row.warn .bpw-service-led { background: #d29922; box-shadow: 0 0 8px rgba(210,153,34,.35); }
      .bpw-service-row.offline .bpw-service-led { background: #f85149; box-shadow: 0 0 8px rgba(248,81,73,.28); }
      .bpw-service-row.checking .bpw-service-led { background: #58a6ff; box-shadow: 0 0 8px rgba(88,166,255,.3); }
      .bpw-service-name { color: #f0f6fc; font-size: 12px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-service-lane, .bpw-service-port, .bpw-service-detail { color: #8b949e; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bpw-service-port { font-family: 'Cascadia Code', Consolas, monospace; color: #dcdcaa; }
      .bpw-service-state { justify-self: start; border: 1px solid #30363d; border-radius: 999px; padding: 3px 8px; color: #c9d1d9; font-size: 10px; font-weight: 800; text-transform: uppercase; }
      .bpw-service-row.online .bpw-service-state { border-color: rgba(63,185,80,.35); color: #7ee787; background: rgba(63,185,80,.1); }
      .bpw-service-row.warn .bpw-service-state { border-color: rgba(210,153,34,.35); color: #ffd166; background: rgba(210,153,34,.1); }
      .bpw-service-row.offline .bpw-service-state { border-color: rgba(248,81,73,.35); color: #ffa198; background: rgba(248,81,73,.08); }
      .bpw-service-actions { display: flex; gap: 5px; justify-content: flex-end; }
      .bpw-mini-btn { border: 1px solid #30363d; background: #161b22; color: #c9d1d9; border-radius: 5px; padding: 4px 7px; font-size: 10px; font-weight: 800; cursor: pointer; white-space: nowrap; }
      .bpw-mini-btn:hover { border-color: #58a6ff; color: #f0f6fc; background: #1b2532; }
      .bpw-chip { border: 1px solid #30363d; border-radius: 999px; padding: 4px 8px; background: #0d1117; color: #8b949e; font-size: 10px; font-weight: 800; white-space: nowrap; }
      .bpw-chip.ok { border-color: rgba(63,185,80,.32); color: #7ee787; }
      .bpw-chip.warn { border-color: rgba(210,153,34,.32); color: #ffd166; }
      .bpw-chip.danger { border-color: rgba(248,81,73,.32); color: #ffa198; }
      @media (max-width: 1100px) {
        .bpw-bar { grid-template-columns: minmax(180px, 1fr); }
        .bpw-actions { justify-content: flex-start; }
        .bpw-flow { grid-template-columns: repeat(2, minmax(120px, 1fr)); }
        .bpw-terminal-strip .bpw-card-body { grid-template-columns: 1fr; }
        .bpw-output-board, .bpw-ports-overview { grid-template-columns: 1fr; }
        .bpw-topology { grid-template-columns: repeat(2, minmax(120px, 1fr)); }
        .bpw-topology-node:after { display: none; }
        .bpw-service-row { grid-template-columns: 1fr; }
        .bpw-service-actions { justify-content: flex-start; }
        .bpw-ports-head { grid-template-columns: 1fr; }
        .bpw-ports-metrics { justify-content: flex-start; }
      }
      @media (max-width: 720px) {
        .bpw-card-grid { grid-template-columns: repeat(2, minmax(82px, 1fr)); }
      }
    `;
    document.head.appendChild(style);
  }

  function enhanceTabTitles() {
    document.querySelectorAll('.bottom-tab').forEach(tab => {
      const id = tab.dataset.tab;
      if (!id || tab.dataset.bpwTitled === '1') return;
      const base = tab.textContent.trim();
      tab.title = TAB_TIPS[id] ? `${base} - ${TAB_TIPS[id]}` : base;
      tab.dataset.bpwTitled = '1';
    });
  }

  function bindActions() {
    document.addEventListener('click', event => {
      const actionEl = event.target.closest('[data-bpw-action]');
      if (!actionEl) return;
      event.preventDefault();
      runAction(actionEl.dataset.bpwAction, actionEl.dataset);
    });
  }

  function observeBottomPanel() {
    const panel = document.getElementById('bottomPanel');
    if (!panel || panel.dataset.bpwObserved === '1') return;
    panel.dataset.bpwObserved = '1';
    const observer = new MutationObserver(() => {
      if (!isRefreshing) scheduleRefresh();
    });
    observer.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }

  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refresh, 80);
  }

  function refresh() {
    const panel = document.getElementById('bottomPanel');
    if (!panel) return;
    isRefreshing = true;
    try {
      panel.classList.add('bpw-enhanced');
      const ctx = getContext();
      renderWorkbenchBar(panel, ctx);
      renderOutputCard(ctx);
      renderProblemsCard(ctx);
      renderTerminalStrip(ctx);
      renderPortsPane(ctx);
      markTabs(ctx);
      enhanceTabTitles();
    } finally {
      setTimeout(() => { isRefreshing = false; }, 0);
    }
  }

  function getContext() {
    const state = window._synbioState || {};
    let snapshot = null;
    try { snapshot = window._synbioAPI?.getActiveWorkspaceSnapshot?.() || null; } catch (_) {}

    const source = state.editor?.getModel?.()?.getValue?.()
      || state.activeFile?.model?.getValue?.()
      || '';
    const compilation = state.lastCompilation || null;
    const compiledFresh = !!(compilation && state.lastCompilationSource === source);
    const problemCounts = countProblems(snapshot);
    const outputCount = document.querySelectorAll('#pane-output .output-line').length;
    const artifacts = ARTIFACTS.map(item => ({ ...item, ready: hasArtifact(item.id) }));
    const readyArtifacts = artifacts.filter(item => item.ready).length;
    const terminalSessions = getTerminalSessions();
    const services = getServices();
    const onlineServices = services.filter(item => item.status === 'online').length;
    const warnServices = services.filter(item => item.status === 'warn' || item.status === 'checking').length;
    const blockedServices = services.filter(item => item.status === 'offline').length;
    const authority = window.ProgramMapWorkbench?.getAuthority?.() || null;
    const fileName = snapshot?.fileName || state.activeFile?.name || authority?.fileLabel || 'mapa-vivo';

    let status = authority?.statusLabel ? `Mapa ${authority.statusLabel}` : 'Mapa pendiente';
    let statusTone = 'idle';
    if (snapshot) {
      if (problemCounts.errors) {
        status = 'Corregir antes de entregar';
        statusTone = 'danger';
      } else if (problemCounts.warnings) {
        status = compiledFresh ? 'Compilado con warnings' : 'Validar warnings';
        statusTone = 'warn';
      } else if (compiledFresh) {
        status = 'Compilacion fresca';
        statusTone = 'ok';
      } else {
        status = snapshot.staleCompilation ? 'Cambios sin recompilar' : 'Listo para compilar';
        statusTone = 'warn';
      }
    }

    const ctx = {
      state,
      snapshot,
      authority,
      source,
      compilation,
      compiledFresh,
      fileName,
      status,
      statusTone,
      problemCounts,
      outputCount,
      artifacts,
      readyArtifacts,
      terminalSessions,
      services,
      onlineServices,
      warnServices,
      blockedServices,
      partCount: snapshot?.partEntries?.length || 0,
      circuitCount: snapshot?.circuits || 0,
      estimatedBp: snapshot?.estimatedBp || 0,
      host: snapshot?.organisms?.join(', ') || 'sin host',
      bsl: snapshot?.biosafetyLevels?.join(', ') || 'pendiente',
    };
    ctx.runtime = getRuntimeContext();
    ctx.eventStats = countOutputEvents();
    ctx.outputEvents = collectOutputEvents(9);
    ctx.readiness = computeReadiness(ctx);
    ctx.actionQueue = buildActionQueue(ctx);
    ctx.serviceGroups = summarizeServiceGroups(ctx.services);
    return ctx;
  }

  function getRuntimeContext() {
    const hasIPC = !!window.synbio;
    const protocol = window.location?.protocol || 'unknown:';
    if (hasIPC) {
      return {
        hasIPC,
        protocol,
        mode: 'Electron IPC activo',
        tone: 'ok',
        detail: 'Bridge nativo disponible para archivos, terminal, compilacion, LSP, Python Engine y servicios locales.',
      };
    }
    if (protocol === 'file:') {
      return {
        hasIPC,
        protocol,
        mode: 'Vista HTML local',
        tone: 'warn',
        detail: 'Modo lectura sin IPC Electron: la UI puede analizar contexto, pero servicios nativos, guardado y terminal real quedan degradados.',
      };
    }
    return {
      hasIPC,
      protocol,
      mode: 'Navegador sin IPC',
      tone: 'warn',
      detail: 'No hay bridge nativo; se mantienen dashboards y acciones copiables, pero no se pueden lanzar procesos locales.',
    };
  }

  function countOutputEvents() {
    const events = collectOutputEvents(5000, false);
    const stats = { total: events.length, error: 0, warning: 0, success: 0, info: 0 };
    events.forEach(event => {
      if (stats[event.severity] !== undefined) stats[event.severity] += 1;
      else stats.info += 1;
    });
    return stats;
  }

  function collectOutputEvents(limit = 9, newestFirst = true) {
    const pane = document.getElementById('pane-output');
    if (!pane) return [];
    const all = Array.from(pane.querySelectorAll('.output-line')).map((line, idx) => {
      const severity = line.classList.contains('error') ? 'error'
        : line.classList.contains('warning') ? 'warning'
        : line.classList.contains('success') ? 'success'
        : 'info';
      const raw = (line.textContent || '').trim();
      const time = raw.match(/^\[([^\]]+)\]/)?.[1] || '';
      const message = raw.replace(/^\[[^\]]+\]\s*/, '').trim() || raw;
      return { idx, severity, time, message };
    });
    const sliced = all.slice(Math.max(0, all.length - limit));
    return newestFirst ? sliced.reverse() : sliced;
  }

  function computeReadiness(ctx) {
    let score = 28;
    const reasons = [];
    if (ctx.snapshot) score += 18;
    else reasons.push('sin BioScript activo conectado');

    if (ctx.problemCounts.errors) {
      score -= Math.min(42, 26 + ctx.problemCounts.errors * 4);
      reasons.push(`${ctx.problemCounts.errors} error(es) bloquean handoff`);
    } else if (ctx.problemCounts.warnings) {
      score -= Math.min(18, 8 + ctx.problemCounts.warnings * 2);
      reasons.push(`${ctx.problemCounts.warnings} warning(s) requieren revision`);
    } else if (ctx.snapshot) {
      score += 12;
    }

    if (ctx.compiledFresh) score += 18;
    else if (ctx.snapshot) reasons.push('artefactos no fijados por compilacion fresca');

    score += Math.min(14, ctx.readyArtifacts * 2);
    if (ctx.runtime.hasIPC) score += 8;
    else reasons.push('IPC nativo no disponible en este modo');

    const serviceRatio = ctx.services.length ? ctx.onlineServices / ctx.services.length : 0;
    score += Math.round(serviceRatio * 12);
    if (ctx.blockedServices) reasons.push(`${ctx.blockedServices} servicio(s) bloqueados`);
    else if (ctx.warnServices) reasons.push(`${ctx.warnServices} servicio(s) en fallback o pendiente`);

    score = Math.max(0, Math.min(100, Math.round(score)));
    const tone = score >= 78 && !ctx.problemCounts.errors ? 'ok' : score >= 48 && !ctx.problemCounts.errors ? 'warn' : 'danger';
    const label = tone === 'ok' ? 'listo operativo' : tone === 'warn' ? 'requiere revision' : 'bloqueado';
    return { score, tone, label, reasons: reasons.slice(0, 4) };
  }

  function buildActionQueue(ctx) {
    const queue = [];
    const add = (item) => queue.push(item);

    if (!ctx.runtime.hasIPC) {
      add({
        tone: 'warn',
        title: 'Activar runtime Electron',
        detail: 'La vista file:// no puede lanzar IPC, LSP ni procesos locales.',
        cta: 'Puertos',
        action: 'open-tab',
        tab: 'ports',
      });
    }
    if (!ctx.snapshot) {
      add({ tone: 'warn', title: 'Conectar diseno activo', detail: 'Abre o sincroniza un BioScript para que la barra gobierne artefactos reales.', cta: 'Mapa', action: 'open-workbench' });
    } else if (ctx.problemCounts.errors) {
      add({ tone: 'danger', title: 'Resolver primer bloqueo', detail: `${ctx.problemCounts.errors} error(es) antes de compilar o entregar laboratorio.`, cta: 'Ir', action: 'first-problem' });
    } else if (!ctx.compiledFresh) {
      add({ tone: 'warn', title: 'Fijar artefactos', detail: 'Compila para convertir el estado vivo en LLVM, SBOL, protocolo, coste y analisis.', cta: 'Compilar', action: 'compile' });
    }

    if (ctx.blockedServices) {
      add({ tone: 'danger', title: 'Revisar servicios bloqueados', detail: `${ctx.blockedServices} servicio(s) no sostienen el flujo actual.`, cta: 'Ports', action: 'open-tab', tab: 'ports' });
    } else if (ctx.warnServices) {
      add({ tone: 'warn', title: 'Confirmar fallbacks', detail: `${ctx.warnServices} servicio(s) funcionan en modo degradado o pendiente.`, cta: 'Ports', action: 'open-tab', tab: 'ports' });
    }

    if (ctx.readyArtifacts < ARTIFACTS.length) {
      add({ tone: 'warn', title: 'Completar salidas', detail: `${ctx.readyArtifacts}/${ARTIFACTS.length} artefactos listos para handoff.`, cta: 'Salidas', action: 'open-tab', tab: 'llvm-ir' });
    } else {
      add({ tone: 'ok', title: 'Preparar handoff', detail: 'Artefactos presentes: revisa protocolo, coste y decision tecnica.', cta: 'Protocolo', action: 'open-tab', tab: 'protocol' });
    }

    if (!ctx.terminalSessions) {
      add({ tone: 'warn', title: 'Abrir terminal contextual', detail: 'La terminal registra comandos reproducibles para validar, compilar y ordenar.', cta: 'Terminal', action: 'open-tab', tab: 'terminal' });
    }

    return queue.slice(0, 5);
  }

  function summarizeServiceGroups(services) {
    const groups = new Map();
    services.forEach(service => {
      const key = service.group || 'Servicios';
      if (!groups.has(key)) groups.set(key, { label: key, total: 0, online: 0, warn: 0, offline: 0, tone: 'ok' });
      const group = groups.get(key);
      group.total += 1;
      if (service.status === 'online') group.online += 1;
      else if (service.status === 'offline') group.offline += 1;
      else group.warn += 1;
      group.tone = group.offline ? 'danger' : group.warn ? 'warn' : group.online ? 'ok' : 'warn';
    });
    return Array.from(groups.values());
  }

  function renderWorkbenchBar(panel, ctx) {
    let bar = document.getElementById('bottomWorkbenchBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'bottomWorkbenchBar';
      bar.className = 'bpw-bar';
      const tabs = panel.querySelector('.bottom-panel-tabs');
      if (tabs) tabs.insertAdjacentElement('afterend', bar);
      else panel.prepend(bar);
    }

    const detail = ctx.snapshot
      ? `${ctx.circuitCount} circuitos | ${ctx.partCount} partes | ${ctx.estimatedBp.toLocaleString()} bp | ${ctx.host} | ${ctx.bsl}`
      : 'El Mapa Vivo coordina bitacora, problemas, terminal, artefactos y handoff del programa aunque no haya archivo abierto.';

    const html = `
      <div class="bpw-context">
        <span class="bpw-kicker">Centro de control inferior</span>
        <strong>${esc(ctx.fileName)} - ${esc(ctx.status)}</strong>
        <span class="bpw-detail">${esc(detail)}</span>
        ${readinessLineHTML(ctx.readiness)}
      </div>
      <div class="bpw-flow">
        ${stepHTML('Diseno', ctx.snapshot ? `${ctx.partCount} partes` : 'mapa activo', ctx.snapshot ? 'ok' : 'idle', ctx.snapshot ? 'focus-editor' : 'open-workbench')}
        ${stepHTML('Calidad', `${ctx.problemCounts.errors}E / ${ctx.problemCounts.warnings}W`, ctx.problemCounts.errors ? 'danger' : ctx.problemCounts.warnings ? 'warn' : ctx.snapshot ? 'ok' : 'idle', 'open-tab', 'problems')}
        ${stepHTML('Terminal', ctx.terminalSessions ? `${ctx.terminalSessions} sesiones` : 'arrancar', ctx.terminalSessions ? 'ok' : 'warn', 'open-tab', 'terminal')}
        ${stepHTML('Puertos', `${ctx.onlineServices}/${ctx.services.length} online`, ctx.blockedServices ? 'danger' : ctx.warnServices ? 'warn' : ctx.onlineServices ? 'ok' : 'idle', 'open-tab', 'ports')}
        ${stepHTML('Compilar', ctx.compiledFresh ? 'fresco' : ctx.snapshot ? 'pendiente' : 'sin buffer', ctx.compiledFresh ? 'ok' : ctx.snapshot ? 'warn' : 'idle', 'compile')}
        ${stepHTML('Handoff', `${ctx.readyArtifacts}/${ARTIFACTS.length} salidas`, ctx.readyArtifacts >= 5 ? 'ok' : ctx.readyArtifacts ? 'warn' : 'idle', 'open-tab', ctx.readyArtifacts ? 'protocol' : 'llvm-ir')}
      </div>
      <div class="bpw-actions">
        <button class="bpw-btn primary" data-bpw-action="compile">Compilar</button>
        <button class="bpw-btn" data-bpw-action="open-tab" data-tab="problems">Riesgos</button>
        <button class="bpw-btn" data-bpw-action="open-tab" data-tab="terminal">Terminal</button>
        <button class="bpw-btn" data-bpw-action="open-tab" data-tab="ports">Puertos</button>
        <button class="bpw-btn ghost" data-bpw-action="open-workbench">Mapa Vivo</button>
      </div>
    `;
    setHTML(bar, html);
  }

  function stepHTML(label, meta, state, action, tab) {
    const tabAttr = tab ? ` data-tab="${escAttr(tab)}"` : '';
    return `
      <button class="bpw-step" data-state="${escAttr(state)}" data-bpw-action="${escAttr(action)}"${tabAttr}>
        <span class="bpw-step-dot"></span>
        <span class="bpw-step-label">${esc(label)}</span>
        <span class="bpw-step-meta">${esc(meta)}</span>
      </button>`;
  }

  function renderOutputCard(ctx) {
    const pane = document.getElementById('pane-output');
    if (!pane) return;
    const card = ensurePaneCard(pane, 'bpwOutputCard', 'bpw-pane-card', node => pane.prepend(node));
    const nextAction = ctx.snapshot
      ? (ctx.problemCounts.errors ? 'Resolver errores y volver a compilar.' : ctx.compiledFresh ? 'Revisar protocolo, coste y analisis.' : 'Compilar para fijar artefactos exportables.')
      : 'Abrir el Mapa Vivo para convertir este log en decisiones trazables del programa.';
    const html = `
      <div class="bpw-card-head">
        <span>Bitacora de decision y evidencia</span>
        <strong>${esc(ctx.readiness.label)} - ${esc(ctx.readiness.score)}/100</strong>
      </div>
      <div class="bpw-card-body">
        <div class="bpw-card-grid">
          ${statHTML('Eventos', ctx.eventStats.total)}
          ${statHTML('Errores / Warn', `${ctx.eventStats.error}/${ctx.eventStats.warning}`)}
          ${statHTML('Readiness', `${ctx.readiness.score}%`)}
          ${statHTML('Salidas', `${ctx.readyArtifacts}/${ARTIFACTS.length}`)}
        </div>
        <div class="bpw-output-board">
          <div class="bpw-decision-brief">
            <div class="bpw-panel-title">Decision operativa <strong>${esc(ctx.status)}</strong></div>
            <div class="bpw-brief-body">
              ${readinessLineHTML(ctx.readiness)}
              <div class="bpw-brief-copy">${esc(nextAction)} ${esc(ctx.runtime.detail)}</div>
              <div class="bpw-action-queue">
                ${ctx.actionQueue.map(actionItemHTML).join('')}
              </div>
            </div>
          </div>
          <div class="bpw-event-stream">
            <div class="bpw-panel-title">Eventos recientes <strong>${esc(ctx.eventStats.total)} total</strong></div>
            ${eventStreamHTML(ctx.outputEvents)}
          </div>
        </div>
        <div class="bpw-card-actions">
          <button class="bpw-btn primary" data-bpw-action="compile">Compilar ahora</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="problems">Calidad</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="ports">Observabilidad</button>
          <button class="bpw-btn" data-bpw-action="terminal-context">Mandar contexto</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="analysis">Decision tecnica</button>
        </div>
      </div>
    `;
    setHTML(card, html);
  }

  function renderProblemsCard(ctx) {
    const pane = document.getElementById('pane-problems');
    if (!pane) return;
    const card = ensurePaneCard(pane, 'bpwProblemsCard', 'bpw-pane-card', node => pane.prepend(node));
    const gate = ctx.problemCounts.errors ? 'Bloqueada por errores' : ctx.problemCounts.warnings ? 'Abierta con warnings' : ctx.snapshot ? 'Abierta' : 'Pendiente de BioScript';
    const html = `
      <div class="bpw-card-head">
        <span>Compuerta de calidad</span>
        <strong>${esc(gate)}</strong>
      </div>
      <div class="bpw-card-body">
        <div class="bpw-card-grid">
          ${statHTML('Errores', ctx.problemCounts.errors)}
          ${statHTML('Warnings', ctx.problemCounts.warnings)}
          ${statHTML('Info', ctx.problemCounts.info)}
          ${statHTML('Estado', ctx.problemCounts.errors ? 'stop' : ctx.problemCounts.warnings ? 'review' : ctx.snapshot ? 'go' : 'setup')}
          ${ctx.snapshot?.coverage ? statHTML('Cobertura', `${ctx.snapshot.coverage.executed}/${ctx.snapshot.coverage.applicable}`) : ''}
        </div>
        ${ctx.snapshot?.coverage?.summary ? `<p style="margin:8px 0 0;font-size:12px;color:#8b949e;">${esc(ctx.snapshot.coverage.summary)}</p>` : ''}
        <div class="bpw-status-line">GC, repeticiones, host, BSL, semantica y diagnosticos LSP se tratan aqui como criterio go/no-go.</div>
        <div class="bpw-card-actions">
          <button class="bpw-btn primary" data-bpw-action="first-problem">Primer hallazgo</button>
          <button class="bpw-btn" data-bpw-action="compile">Validar de nuevo</button>
          <button class="bpw-btn" data-bpw-action="terminal-run" data-command="${escAttr(buildCommand(ctx, 'validate'))}">Validar en terminal</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="analysis">Analisis</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="ports">Puertos</button>
        </div>
      </div>
    `;
    setHTML(card, html);
  }

  function renderTerminalStrip(ctx) {
    const pane = document.getElementById('pane-terminal');
    if (!pane) return;
    const card = ensurePaneCard(pane, 'bpwTerminalStrip', 'bpw-terminal-strip', node => {
      const toolbar = pane.querySelector(':scope > .st-toolbar');
      if (toolbar) toolbar.insertAdjacentElement('afterend', node);
      else pane.prepend(node);
    });
    const command = buildCommand(ctx, ctx.problemCounts.errors ? 'validate' : 'build');
    const terminalBridge = ctx.services.find(item => item.id === 'terminal-pty');
    const bridgeText = terminalBridge ? `${terminalBridge.stateLabel} - ${terminalBridge.detail}` : 'bridge pendiente';
    const validateCommand = buildCommand(ctx, 'validate');
    const orderCommand = buildCommand(ctx, 'order');
    const toolsCommand = 'synbio tools check --verbose';
    const html = `
      <div class="bpw-card-body">
        <div class="bpw-status-line"><strong style="color:#f0f6fc;">Terminal operativa Bio CLI</strong><br>${esc(ctx.terminalSessions)} sesion(es), ${esc(bridgeText)}</div>
        <code class="bpw-command">${esc(command)}</code>
        <div class="bpw-command-deck">
          <button class="bpw-btn primary" data-bpw-action="terminal-context">Mandar contexto</button>
          <button class="bpw-btn" data-bpw-action="terminal-run" data-command="${escAttr(command)}">Ejecutar build</button>
          <button class="bpw-btn" data-bpw-action="terminal-run" data-command="${escAttr(validateCommand)}">Validar</button>
          <button class="bpw-btn" data-bpw-action="terminal-run" data-command="${escAttr(toolsCommand)}">Tools</button>
          <button class="bpw-btn" data-bpw-action="terminal-run" data-command="${escAttr(orderCommand)}">Orden</button>
          <button class="bpw-btn" data-bpw-action="copy-command" data-command="${escAttr(command)}">Copiar</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="output">Bitacora</button>
          <button class="bpw-btn" data-bpw-action="open-tab" data-tab="ports">Puertos</button>
        </div>
      </div>
    `;
    setHTML(card, html);
  }

  function renderPortsPane(ctx) {
    const pane = document.getElementById('pane-ports');
    if (!pane) return;
    const summaryTone = ctx.blockedServices ? 'danger' : ctx.warnServices ? 'warn' : ctx.onlineServices ? 'ok' : 'warn';
    const runtimeTone = ctx.runtime.tone || 'warn';
    const html = `
      <div class="bpw-ports-shell">
        <div class="bpw-ports-head">
          <div>
            <strong>Observabilidad de puertos, IPC y servicios cientificos</strong>
            <span>Esta vista no es decorativa: explica que sostiene compilacion, terminal, LSP, Python Engine, artefactos y handoff, y que queda degradado si el runtime no es Electron.</span>
          </div>
          <div class="bpw-ports-metrics">
            <span class="bpw-chip ${summaryTone}">${esc(ctx.onlineServices)}/${esc(ctx.services.length)} online</span>
            <span class="bpw-chip ${ctx.warnServices ? 'warn' : ''}">${esc(ctx.warnServices)} revisar</span>
            <span class="bpw-chip ${ctx.blockedServices ? 'danger' : 'ok'}">${esc(ctx.blockedServices)} bloqueados</span>
            <button class="bpw-mini-btn" data-bpw-action="refresh-services">Refrescar</button>
          </div>
        </div>
        <div class="bpw-ports-overview">
          <div class="bpw-runtime-card">
            <div class="bpw-panel-title">Runtime actual <strong>${esc(ctx.runtime.protocol)}</strong></div>
            <div class="bpw-runtime-body">
              <div class="bpw-runtime-mode">
                <span class="bpw-chip ${runtimeTone}">${esc(ctx.runtime.mode)}</span>
                <span class="bpw-chip ${ctx.terminalSessions ? 'ok' : 'warn'}">${esc(ctx.terminalSessions)} terminal(es)</span>
                <span class="bpw-chip ${ctx.compiledFresh ? 'ok' : 'warn'}">${ctx.compiledFresh ? 'compilacion fresca' : 'compilacion pendiente'}</span>
              </div>
              <div class="bpw-runtime-detail">${esc(ctx.runtime.detail)}</div>
              <div class="bpw-action-queue">
                ${ctx.actionQueue.slice(0, 3).map(actionItemHTML).join('')}
              </div>
            </div>
          </div>
          <div class="bpw-port-map">
            <div class="bpw-panel-title">Mapa de dependencia operativo <strong>${esc(ctx.readiness.score)}/100</strong></div>
            <div class="bpw-topology">
              ${topologyNodeHTML('Editor/Mapa', ctx.snapshot ? `${ctx.partCount} partes` : 'sin buffer', ctx.snapshot ? 'ok' : 'warn')}
              ${topologyNodeHTML('Calidad', `${ctx.problemCounts.errors}E/${ctx.problemCounts.warnings}W`, ctx.problemCounts.errors ? 'danger' : ctx.problemCounts.warnings ? 'warn' : ctx.snapshot ? 'ok' : 'warn')}
              ${topologyNodeHTML('IPC/LSP', ctx.runtime.hasIPC ? 'bridge activo' : 'sin IPC', ctx.runtime.hasIPC ? 'ok' : 'warn')}
              ${topologyNodeHTML('Artefactos', `${ctx.readyArtifacts}/${ARTIFACTS.length}`, ctx.readyArtifacts >= 5 ? 'ok' : ctx.readyArtifacts ? 'warn' : 'danger')}
              ${topologyNodeHTML('Lab/Handoff', hasArtifact('opentrons-content') ? 'OT-2 listo' : 'pendiente', hasArtifact('opentrons-content') ? 'ok' : 'warn')}
            </div>
            <div class="bpw-group-strip">
              ${ctx.serviceGroups.map(groupChipHTML).join('')}
            </div>
          </div>
        </div>
        <div class="bpw-service-table">
          ${ctx.services.map(serviceRowHTML).join('')}
        </div>
      </div>
    `;
    setHTML(pane, html);
  }

  function serviceRowHTML(service) {
    const docsButton = service.docs
      ? `<button class="bpw-mini-btn" data-bpw-action="open-url" data-url="${escAttr(service.docs)}">Docs</button>`
      : '';
    const commandButton = service.command
      ? `<button class="bpw-mini-btn" data-bpw-action="terminal-run" data-command="${escAttr(service.command)}">Terminal</button>`
      : '';
    return `
      <div class="bpw-service-row ${escAttr(service.status)}">
        <div class="bpw-service-main">
          <span class="bpw-service-led"></span>
          <span class="bpw-service-name">${esc(service.label)}</span>
          <span class="bpw-service-lane">${esc(service.group || 'Servicio')} - ${esc(service.lane)}</span>
        </div>
        <span class="bpw-service-port">${esc(service.port)}</span>
        <span class="bpw-service-state">${esc(service.stateLabel)}</span>
        <span class="bpw-service-detail" title="${escAttr(service.impact || service.detail)}">${esc(service.detail)} - ${esc(service.impact || '')}</span>
        <span class="bpw-service-actions">
          ${docsButton}
          ${commandButton}
        </span>
      </div>`;
  }

  function statHTML(label, value) {
    return `<div class="bpw-stat"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  }

  function readinessLineHTML(readiness) {
    const score = Math.max(0, Math.min(100, Number(readiness?.score || 0)));
    const tone = readiness?.tone || 'warn';
    const label = readiness?.label || 'pendiente';
    return `
      <div class="bpw-readiness-line" style="--bpw-meter:${score}%">
        <span class="bpw-readiness-chip ${escAttr(tone)}">${esc(label)}</span>
        <span class="bpw-meter"><span class="bpw-meter-fill"></span></span>
        <span class="bpw-score">${esc(score)}/100</span>
      </div>`;
  }

  function actionItemHTML(item) {
    const tabAttr = item.tab ? ` data-tab="${escAttr(item.tab)}"` : '';
    const commandAttr = item.command ? ` data-command="${escAttr(item.command)}"` : '';
    const action = item.action || 'open-tab';
    return `
      <div class="bpw-action-item ${escAttr(item.tone || 'warn')}">
        <span class="bpw-action-mark"></span>
        <span class="bpw-action-copy">
          <strong>${esc(item.title || 'Accion pendiente')}</strong>
          <span>${esc(item.detail || '')}</span>
        </span>
        <button class="bpw-mini-btn" data-bpw-action="${escAttr(action)}"${tabAttr}${commandAttr}>${esc(item.cta || 'Abrir')}</button>
      </div>`;
  }

  function eventStreamHTML(events) {
    if (!events || !events.length) {
      return `<div class="bpw-event-empty">Todavia no hay eventos. Ejecuta una compilacion, valida el diseno o usa el Mapa Vivo para generar una traza util.</div>`;
    }
    return `<div class="bpw-event-list">${events.map(event => `
      <div class="bpw-event-row ${escAttr(event.severity)}">
        <span class="bpw-event-sev">${esc(event.severity)}</span>
        <span class="bpw-event-message">${event.time ? `<strong style="color:#8b949e;">${esc(event.time)}</strong> ` : ''}${esc(event.message)}</span>
      </div>`).join('')}</div>`;
  }

  function topologyNodeHTML(title, detail, tone) {
    return `<div class="bpw-topology-node ${escAttr(tone || 'warn')}"><strong>${esc(title)}</strong><span>${esc(detail)}</span></div>`;
  }

  function groupChipHTML(group) {
    const tone = group.tone || 'warn';
    return `<span class="bpw-chip ${escAttr(tone)}">${esc(group.label)} ${esc(group.online)}/${esc(group.total)}</span>`;
  }

  function ensurePaneCard(pane, id, className, insert) {
    let card = document.getElementById(id);
    if (!card || !pane.contains(card)) {
      card = document.createElement('div');
      card.id = id;
      card.className = className;
      insert(card);
    }
    return card;
  }

  function markTabs(ctx) {
    document.querySelectorAll('.bottom-tab').forEach(tab => {
      tab.classList.remove('bpw-tab-ready', 'bpw-tab-warn', 'bpw-tab-danger');
    });
    const problems = document.querySelector('.bottom-tab[data-tab="problems"]');
    if (problems) {
      if (ctx.problemCounts.errors) problems.classList.add('bpw-tab-danger');
      else if (ctx.problemCounts.warnings) problems.classList.add('bpw-tab-warn');
      else if (ctx.snapshot) problems.classList.add('bpw-tab-ready');
    }
    const ports = document.querySelector('.bottom-tab[data-tab="ports"]');
    if (ports) {
      if (ctx.blockedServices) ports.classList.add('bpw-tab-danger');
      else if (ctx.warnServices) ports.classList.add('bpw-tab-warn');
      else if (ctx.onlineServices) ports.classList.add('bpw-tab-ready');
    }
    const tabReady = new Set(ctx.artifacts.filter(item => item.ready).map(item => item.tab));
    tabReady.forEach(tabId => {
      document.querySelector(`.bottom-tab[data-tab="${tabId}"]`)?.classList.add('bpw-tab-ready');
    });
  }

  function runAction(action, data = {}) {
    if (action === 'open-tab') return openBottomTab(data.tab || 'output');
    if (action === 'compile') return compileActive();
    if (action === 'open-workbench') return openCentralWorkbench();
    if (action === 'focus-editor') return focusEditor();
    if (action === 'first-problem') return openFirstProblem();
    if (action === 'terminal-context') return writeTerminalContext();
    if (action === 'terminal-run') return runTerminalCommand(data.command || buildCommand(getContext(), 'build'));
    if (action === 'refresh-services') return refreshServices();
    if (action === 'open-url') return openUrl(data.url || '');
    if (action === 'copy-command') return copyText(data.command || '', 'Comando copiado');
  }

  function openBottomTab(tabId) {
    if (!tabId) return;
    const api = window._synbioAPI;
    if (api?.openBottomTab) api.openBottomTab(tabId);
    else document.querySelector(`.bottom-tab[data-tab="${tabId}"]`)?.click();
    if (tabId === 'terminal') {
      setTimeout(() => {
        try { window.SynBioTerminal?.fitAll?.(); } catch (_) {}
        try { window.SynBioTerminal?.getActiveTerminal?.()?.term?.focus?.(); } catch (_) {}
      }, 60);
    }
  }

  function compileActive() {
    const api = window._synbioAPI;
    if (api?.simulateCompile) return api.simulateCompile();
    logSafe('Compile API no disponible todavia', 'warning');
  }

  function openCentralWorkbench() {
    if (window.ProgramMapWorkbench?.open) return window.ProgramMapWorkbench.open({ source: 'bottom-panel' });
    const btn = document.getElementById('titlebarCodeWorkbenchBtn');
    if (btn) return btn.click();
    try { window._synbioAPI?.openQuickAccess?.('commands', 'Mapa Vivo'); } catch (_) {}
  }

  function focusEditor() {
    try { window._synbioAPI?.switchToEditorView?.(); } catch (_) {}
    try { window._synbioState?.editor?.focus?.(); } catch (_) {}
  }

  function openFirstProblem() {
    openBottomTab('problems');
    if (window.BottomPanelActions?.cycleProblem) return window.BottomPanelActions.cycleProblem(+1);
    const row = document.querySelector('#pane-problems [data-problem-line]');
    if (row) row.click();
    else logSafe('Sin hallazgos activos', 'success');
  }

  function writeTerminalContext() {
    const ctx = getContext();
    openBottomTab('terminal');
    const lines = [
      '',
      '[SynBio context]',
      `file: ${ctx.fileName}`,
      `status: ${ctx.status}`,
      `parts: ${ctx.partCount} | circuits: ${ctx.circuitCount} | bp: ${ctx.estimatedBp}`,
      `quality: ${ctx.problemCounts.errors} errors / ${ctx.problemCounts.warnings} warnings`,
      `artifacts: ${ctx.readyArtifacts}/${ARTIFACTS.length}`,
      `next: ${buildCommand(ctx, ctx.problemCounts.errors ? 'validate' : 'build')}`,
      '',
    ];
    const payload = `\r\n\x1b[36m${lines.join('\r\n')}\x1b[0m\r\n`;
    setTimeout(() => {
      const ok = window.SynBioTerminal?.writeToActive?.(payload);
      if (!ok) logSafe('Terminal no disponible para recibir contexto', 'warning');
    }, 80);
  }

  function runTerminalCommand(command) {
    const clean = String(command || '').trim();
    if (!clean) return;
    openBottomTab('terminal');
    setTimeout(async () => {
      let active = null;
      try { active = window.SynBioTerminal?.getActiveTerminal?.(); } catch (_) {}
      if (!active && window.SynBioTerminal?.createTerminal) {
        try { active = await window.SynBioTerminal.createTerminal('synbio'); } catch (_) {}
      }
      if (window.SynBioTerminal?.runCommand?.(clean)) {
        logSafe(`Terminal: ${clean}`, 'info');
        return;
      }
      const payload = clean + '\r';
      if (active?.processId && window.synbio?.terminalWrite) {
        try {
          window.synbio.terminalWrite(active.processId, payload);
          logSafe(`Terminal: ${clean}`, 'info');
          return;
        } catch (_) {}
      }
      if (active?.term?.paste) {
        try {
          active.term.paste(payload);
          logSafe(`Terminal: ${clean}`, 'info');
          return;
        } catch (_) {}
      }
      const echoed = window.SynBioTerminal?.writeToActive?.(`\r\n$ ${clean}\r\n`);
      if (!echoed) logSafe('Terminal no disponible para ejecutar el comando', 'warning');
    }, 120);
  }

  function openUrl(url) {
    const clean = String(url || '').trim();
    if (!clean) return;
    if (window.synbio?.openExternal) {
      window.synbio.openExternal(clean);
      return;
    }
    try { window.open(clean, '_blank', 'noopener'); }
    catch (_) { copyText(clean, 'URL copiada'); }
  }

  function buildCommand(ctx, kind) {
    const file = quoteCli(ctx.fileName || 'active.bio');
    if (kind === 'validate') return `synbio validate ${file} --rules biosafety`;
    if (kind === 'order') return `synbio order ${file} --provider idt --quote`;
    return `synbio build ${file} --target all`;
  }

  function quoteCli(value) {
    const text = String(value || 'active.bio');
    return /\s/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
  }

  function countProblems(snapshot) {
    const out = { errors: 0, warnings: 0, info: 0 };
    const fromSnapshot = snapshot?.diagnosticSummary || {};
    out.errors = Number(fromSnapshot.errors || 0);
    out.warnings = Number(fromSnapshot.warnings || 0);
    out.info = Number(fromSnapshot.infos || 0);

    const rows = Array.from(document.querySelectorAll('#pane-problems [data-problem-line], #pane-problems .output-line'));
    let domErrors = 0;
    let domWarnings = 0;
    let domInfo = 0;
    rows.forEach(row => {
      const text = (row.textContent || '').toLowerCase();
      const style = row.getAttribute('style') || '';
      if (row.classList.contains('error') || /error|errores|#f85149/i.test(style) || text.includes('error')) domErrors += 1;
      else if (row.classList.contains('warning') || /warning|warnings|#d29922/i.test(style) || text.includes('warning')) domWarnings += 1;
      else if (!text.includes('no problems') && !text.includes('no se detectan')) domInfo += 1;
    });
    out.errors = Math.max(out.errors, domErrors);
    out.warnings = Math.max(out.warnings, domWarnings);
    out.info = Math.max(out.info, domInfo);
    return out;
  }

  function hasArtifact(id) {
    const text = readContent(id);
    if (!text) return false;
    if (/^compile to generate/i.test(text)) return false;
    if (/^\(no .*\)/i.test(text)) return false;
    if (/no .*available/i.test(text)) return false;
    return text.length > 8;
  }

  function readContent(id) {
    const el = document.getElementById(id);
    return (el?.textContent || '').trim();
  }

  function getServices() {
    return SERVICE_DEFINITIONS.map(def => ({
      ...def,
      ...getServiceState(def),
    }));
  }

  function getServiceState(def) {
    if (def.kind === 'compiler') {
      return window.synbio?.compileFullPipeline
        ? service('online', 'online', 'compile-full IPC disponible')
        : service('offline', 'offline', 'sin bridge de compilacion');
    }
    if (def.kind === 'build') {
      return window.SynBioBuildEngine?.runBuild
        ? service('online', 'online', 'pipeline de stages cargado')
        : service('warn', 'pendiente', 'motor build aun no inicializado');
    }
    if (def.kind === 'artifact') {
      return hasArtifact(def.artifactId)
        ? service('online', 'listo', 'protocolo OT-2 generado')
        : service('warn', 'pendiente', 'compila para generar handoff');
    }
    return serviceState.get(def.id) || service('checking', 'check', 'esperando sondeo');
  }

  function service(status, stateLabel, detail) {
    return { status, stateLabel, detail, checkedAt: Date.now() };
  }

  async function refreshServices() {
    if (servicesRefreshing) return;
    servicesRefreshing = true;
    SERVICE_DEFINITIONS.forEach(def => {
      if (['health', 'lsp', 'pty'].includes(def.kind) && !serviceState.has(def.id)) {
        serviceState.set(def.id, service('checking', 'check', 'sondeando'));
      }
    });
    scheduleRefresh();
    try {
      const probes = SERVICE_DEFINITIONS
        .filter(def => ['health', 'lsp', 'pty'].includes(def.kind))
        .map(async def => {
          serviceState.set(def.id, await probeService(def));
        });
      await Promise.all(probes);
    } finally {
      servicesRefreshing = false;
      scheduleRefresh();
    }
  }

  async function probeService(def) {
    if (def.kind === 'health') return probeHealthService(def);
    if (def.kind === 'lsp') return probeLspService();
    if (def.kind === 'pty') return probeTerminalBridge();
    return service('warn', 'pendiente', 'sin probe');
  }

  async function probeHealthService(def) {
    if (!window.synbio?.fetchUrl) {
      return service('offline', 'offline', 'requiere Electron IPC');
    }
    const started = performance.now();
    try {
      const result = await window.synbio.fetchUrl(def.endpoint, { timeout: 900, maxBytes: 8192 });
      const ms = Math.max(1, Math.round(performance.now() - started));
      if (!result?.success) return service('offline', 'offline', result?.error || `HTTP ${result?.status || '?'}`);
      let payload = null;
      try { payload = JSON.parse(result.body || '{}'); } catch (_) {}
      const stateLabel = payload?.status === 'healthy' ? 'healthy' : 'online';
      const detail = payload?.uptime != null ? `${stateLabel}, ${ms} ms, uptime ${Number(payload.uptime).toFixed(1)}s` : `${stateLabel}, ${ms} ms`;
      return service('online', stateLabel, detail);
    } catch (error) {
      return service('offline', 'offline', error?.message || 'sin respuesta');
    }
  }

  async function probeLspService() {
    if (!window.synbio?.getLspStatus) {
      return service('offline', 'offline', 'getLspStatus no disponible');
    }
    try {
      const status = await window.synbio.getLspStatus();
      if (status?.running) return service('online', 'running', status.pid ? `pid ${status.pid}` : 'stdio activo');
      return service('warn', 'stopped', 'LSP no esta levantado');
    } catch (error) {
      return service('offline', 'offline', error?.message || 'sin estado LSP');
    }
  }

  async function probeTerminalBridge() {
    const hasBridge = !!(window.synbio?.terminalSpawnPty || window.synbio?.terminalSpawn);
    if (!hasBridge) return service('offline', 'offline', 'terminal IPC no disponible');
    try {
      const status = window.synbio?.checkPtyAvailable ? await window.synbio.checkPtyAvailable() : null;
      if (status?.available) return service('online', 'pty', 'node-pty nativo disponible');
      return service('warn', 'fallback', 'child_process fallback disponible');
    } catch (error) {
      return service('warn', 'fallback', error?.message || 'PTY sin confirmar');
    }
  }

  function getTerminalSessions() {
    try {
      const term = window.SynBioTerminal;
      return typeof term?.listTerminals === 'function' ? (term.listTerminals()?.length || 0) : 0;
    } catch (_) {
      return 0;
    }
  }

  async function copyText(text, okMessage) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      logSafe(okMessage || 'Copiado', 'success');
    } catch (_) {
      logSafe('No se pudo copiar al portapapeles', 'warning');
    }
  }

  function setHTML(element, html) {
    if (!element || element.__bpwHTML === html) return;
    element.__bpwHTML = html;
    element.innerHTML = html;
  }

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escAttr(value) {
    return esc(value).replace(/`/g, '&#96;');
  }

  function logSafe(message, level = 'info') {
    try { (window._synbioLog || console.log)(message, level); }
    catch (_) { console.log(message); }
  }

  window.BottomPanelWorkbench = { refresh, refreshServices, getContext, openBottomTab };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();