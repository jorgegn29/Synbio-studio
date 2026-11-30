/* ============================================================================
   SynBio Studio — Opentrons OT-2 Integration Engine (opentrons-engine.js)

   Feature 12.1: Real Opentrons OT-2 lab robot integration.

   §1   Opentrons HTTP REST API Client (port 31950)
   §2   Opentrons SSE (Server-Sent Events) for real-time state
   §3   Protocol Python SDK Code Generator (apiLevel 2.16)
   §4   Labware & Pipette Definitions (from opentrons_shared_data)
   §5   OT-2 Deck Map SVG Renderer
   §6   Protocol Templates (Golden Gate, Gibson, PCR, Serial Dilution, etc.)
   §7   Run Monitor & Command Queue Viewer
   §8   Panel UI
   §9   CSS Injection
   §10  Public API

   References:
   ───────────
   - Opentrons HTTP API: https://docs.opentrons.com/v2/robot_api.html
   - Opentrons Python API v2: https://docs.opentrons.com/v2/
   - REST endpoints: /health, /protocols, /runs, /instruments, /modules
   - SSE: /runs/{id}/commands — Server-Sent Events for run progress
   - Labware definitions: opentrons/shared-data (GitHub)
   - Python SDK: protocol_api.ProtocolContext (apiLevel 2.16+)
   - Opentrons Labware Library: https://labware.opentrons.com/
   ============================================================================ */

window.OpentronsEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — OPENTRONS HTTP REST API CLIENT
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // The OT-2 exposes a REST API on http://<robot-ip>:31950
  // API documentation: https://docs.opentrons.com/v2/robot_api.html
  //
  // Key endpoints (Opentrons robot-server v7.x):
  //   GET  /health                        — Robot health & system info
  //   GET  /instruments                    — Attached pipettes
  //   GET  /modules                        — Attached modules (TC, mag, temp)
  //   POST /protocols                      — Upload a .py protocol
  //   GET  /protocols                      — List uploaded protocols
  //   GET  /protocols/{id}                 — Protocol details
  //   DELETE /protocols/{id}               — Delete protocol
  //   POST /runs                           — Create a new run from protocol
  //   GET  /runs                           — List runs
  //   GET  /runs/{id}                      — Run details
  //   POST /runs/{id}/actions              — Start/pause/resume/stop/cancel
  //   GET  /runs/{id}/commands             — Command queue (SSE capable)
  //   POST /robot/lights                   — Rail lights on/off
  //   POST /robot/home                     — Home the gantry
  //   GET  /deck_configuration             — Current deck layout
  // ═══════════════════════════════════════════════════════════════════════════

  const DEFAULT_PORT = 31950;
  const API_VERSION = '3';  // Opentrons API header: Opentrons-Version

  /** Active connection state */
  let _conn = {
    ip: '',
    port: DEFAULT_PORT,
    connected: false,
    health: null,
    instruments: null,
    modules: null,
    protocols: [],
    runs: [],
    activeRunId: null,
    sseSource: null,
  };

  /** Build base URL */
  function _baseUrl() {
    return `http://${_conn.ip}:${_conn.port}`;
  }

  /** Standard headers for OT-2 API */
  function _headers(extra = {}) {
    return {
      'Content-Type': 'application/json',
      'Opentrons-Version': API_VERSION,
      ...extra,
    };
  }

  /**
   * HTTP request to OT-2 robot.
   * Uses Electron net module (IPC) to bypass CSP, falls back to fetch.
   */
  async function _apiRequest(path, opts = {}) {
    const url = `${_baseUrl()}${path}`;
    const method = opts.method || 'GET';
    const headers = _headers(opts.headers || {});
    const body = opts.body ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : null;

    _log(`API ${method} ${path}`, 'info');

    try {
      // Electron IPC → main process net module
      if (typeof require !== 'undefined') {
        const { ipcRenderer } = require('electron');
        if (ipcRenderer) {
          const resp = await ipcRenderer.invoke('net-request', { url, method, headers, body });
          if (typeof resp === 'string') {
            try { return JSON.parse(resp); } catch { return resp; }
          }
          return resp;
        }
      }
    } catch (_) { /* fallback */ }

    // Fallback: fetch (works in dev / simulation mode)
    const fetchOpts = { method, headers };
    if (body) fetchOpts.body = body;

    const resp = await fetch(url, fetchOpts);
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status}: ${text}`);
    }
    return await resp.json();
  }

  /**
   * Upload a file (multipart/form-data) to OT-2.
   * Used for protocol upload (POST /protocols).
   */
  async function _apiUpload(path, filename, content) {
    const url = `${_baseUrl()}${path}`;
    _log(`API UPLOAD ${path} (${filename})`, 'info');

    const formData = new FormData();
    const blob = new Blob([content], { type: 'text/x-python' });
    formData.append('files', blob, filename);

    try {
      if (window.synbio?.netUpload) {
        const resp = await window.synbio.netUpload({
          url,
          headers: { 'Opentrons-Version': API_VERSION },
          filename,
          content,
          fieldName: 'files',
        });
        if (!resp?.success) {
          throw new Error(resp?.error || `Upload failed: HTTP ${resp?.status || '?'}`);
        }
        const body = resp.body;
        if (typeof body === 'string') {
          try { return JSON.parse(body); } catch { return body; }
        }
        return body;
      }
    } catch (err) {
      _log(`IPC upload fallback: ${err.message}`, 'warning');
    }

    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Opentrons-Version': API_VERSION },
      body: formData,
    });
    if (!resp.ok) throw new Error(`Upload failed: HTTP ${resp.status}`);
    return await resp.json();
  }

  // ── Robot Health ──────────────────────────────────────────────

  async function getHealth() {
    const data = await _apiRequest('/health');
    _conn.health = data;
    return data;
  }

  // ── Instruments (Pipettes) ────────────────────────────────────

  async function getInstruments() {
    const data = await _apiRequest('/instruments');
    _conn.instruments = data;
    return data;
  }

  // ── Modules (TC, Mag, Temp, Heater-Shaker) ───────────────────

  async function getModules() {
    const data = await _apiRequest('/modules');
    _conn.modules = data;
    return data;
  }

  // ── Protocols ─────────────────────────────────────────────────

  async function listProtocols() {
    const data = await _apiRequest('/protocols');
    _conn.protocols = data.data || [];
    return _conn.protocols;
  }

  async function uploadProtocol(pythonCode, filename) {
    const data = await _apiUpload('/protocols', filename || 'synbio_protocol.py', pythonCode);
    if (data.data) _conn.protocols.push(data.data);
    return data;
  }

  async function getProtocol(protocolId) {
    return await _apiRequest(`/protocols/${encodeURIComponent(protocolId)}`);
  }

  async function deleteProtocol(protocolId) {
    return await _apiRequest(`/protocols/${encodeURIComponent(protocolId)}`, { method: 'DELETE' });
  }

  // ── Runs ──────────────────────────────────────────────────────

  async function listRuns() {
    const data = await _apiRequest('/runs');
    _conn.runs = data.data || [];
    return _conn.runs;
  }

  async function createRun(protocolId) {
    const data = await _apiRequest('/runs', {
      method: 'POST',
      body: { data: { protocolId } },
    });
    if (data.data) {
      _conn.activeRunId = data.data.id;
      _conn.runs.push(data.data);
    }
    return data;
  }

  async function getRun(runId) {
    return await _apiRequest(`/runs/${encodeURIComponent(runId)}`);
  }

  /** Run actions: play, pause, stop, cancel */
  async function runAction(runId, action) {
    return await _apiRequest(`/runs/${encodeURIComponent(runId)}/actions`, {
      method: 'POST',
      body: { data: { actionType: action } },
    });
  }

  async function startRun(runId) { return runAction(runId, 'play'); }
  async function pauseRun(runId) { return runAction(runId, 'pause'); }
  async function stopRun(runId)  { return runAction(runId, 'stop'); }
  async function cancelRun(runId){ return runAction(runId, 'cancel'); }

  async function getRunCommands(runId) {
    return await _apiRequest(`/runs/${encodeURIComponent(runId)}/commands`);
  }

  // ── Robot Control ─────────────────────────────────────────────

  async function homeRobot() {
    return await _apiRequest('/robot/home', {
      method: 'POST',
      body: { target: 'robot' },
    });
  }

  async function setLights(on) {
    return await _apiRequest('/robot/lights', {
      method: 'POST',
      body: { on },
    });
  }

  async function getDeckConfiguration() {
    return await _apiRequest('/deck_configuration');
  }

  // ── Connection Flow ───────────────────────────────────────────

  async function connect(ip, port) {
    _conn.ip = ip;
    _conn.port = port || DEFAULT_PORT;
    _conn.connected = false;

    _log(`Conectando a OT-2 en ${_conn.ip}:${_conn.port}...`, 'info');
    _setStatus(`Conectando a ${_conn.ip}:${_conn.port}...`);

    try {
      const health = await getHealth();
      _conn.connected = true;
      _log(`Conectado: ${health.name || 'OT-2'} — API ${health.api_version || '?'}`, 'success');

      // Fetch instruments and modules in parallel
      const [instruments, modules] = await Promise.all([
        getInstruments().catch(() => null),
        getModules().catch(() => null),
      ]);

      _setStatus(`Conectado a ${health.name || 'OT-2'} (${_conn.ip})`);
      _refreshPanelState();
      return { success: true, health, instruments, modules };
    } catch (e) {
      _conn.connected = false;
      _log(`Error de conexión: ${e.message}`, 'error');
      _setStatus(`Error: ${e.message}`);
      return { success: false, error: e.message };
    }
  }

  function disconnect() {
    if (_conn.sseSource) {
      _conn.sseSource.close();
      _conn.sseSource = null;
    }
    _conn.connected = false;
    _conn.health = null;
    _conn.instruments = null;
    _conn.modules = null;
    _conn.activeRunId = null;
    _setStatus('Desconectado');
    _refreshPanelState();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — SSE (Server-Sent Events) FOR REAL-TIME STATE
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // The OT-2 robot-server supports SSE for streaming run status:
  //   GET /runs/{id}/commands?cursor=0&pageLength=0
  //   Accept: text/event-stream
  //
  // Events include command execution status, errors, and run progress.
  // ═══════════════════════════════════════════════════════════════════════════

  let _sseCallbacks = [];

  function onRunEvent(callback) {
    _sseCallbacks.push(callback);
    return () => { _sseCallbacks = _sseCallbacks.filter(c => c !== callback); };
  }

  function _fireRunEvent(event) {
    for (const cb of _sseCallbacks) {
      try { cb(event); } catch (e) { console.error('[OT2 SSE] callback error:', e); }
    }
  }

  function startSSE(runId) {
    if (_conn.sseSource) _conn.sseSource.close();

    const url = `${_baseUrl()}/runs/${encodeURIComponent(runId)}/commands?cursor=0&pageLength=0`;
    _log(`SSE: Conectando a stream de comandos (run ${runId.slice(0, 8)}...)`, 'info');

    try {
      const es = new EventSource(url);
      _conn.sseSource = es;

      es.onopen = () => {
        _log('SSE: Stream conectado ✓', 'success');
        _fireRunEvent({ type: 'connected', runId });
      };

      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          _fireRunEvent({ type: 'command', runId, data });
          _updateRunProgress(data);
        } catch (e) {
          _fireRunEvent({ type: 'raw', runId, raw: event.data });
        }
      };

      es.addEventListener('RunUpdate', (event) => {
        try {
          const data = JSON.parse(event.data);
          _fireRunEvent({ type: 'run-update', runId, data });
          _handleRunUpdate(data);
        } catch (_) {}
      });

      es.addEventListener('CommandUpdate', (event) => {
        try {
          const data = JSON.parse(event.data);
          _fireRunEvent({ type: 'command-update', runId, data });
          _updateCommandStatus(data);
        } catch (_) {}
      });

      es.onerror = (err) => {
        _log('SSE: Error en stream — reconectando...', 'warn');
        _fireRunEvent({ type: 'error', runId, error: err });
      };
    } catch (e) {
      _log(`SSE: No se pudo conectar — ${e.message}`, 'error');
    }
  }

  function stopSSE() {
    if (_conn.sseSource) {
      _conn.sseSource.close();
      _conn.sseSource = null;
      _log('SSE: Stream cerrado', 'info');
    }
  }

  function _updateRunProgress(data) {
    const progressEl = _panel?.querySelector('#ot-run-progress');
    if (!progressEl) return;

    if (data.status === 'running' && data.commands) {
      const total = data.commands.length || 1;
      const completed = data.commands.filter(c => c.status === 'succeeded').length;
      const pct = Math.round(completed / total * 100);
      progressEl.innerHTML = `
        <div class="ot-progress-bar"><div class="ot-progress-fill" style="width:${pct}%"></div></div>
        <span class="ot-progress-text">${completed}/${total} comandos (${pct}%)</span>
      `;
    }
  }

  function _handleRunUpdate(data) {
    if (data.status === 'succeeded') {
      _setStatus('Run completado ✓');
      _log('Run completado exitosamente', 'success');
      stopSSE();
    } else if (data.status === 'failed') {
      _setStatus(`Run fallido: ${data.errors?.[0]?.detail || 'Error desconocido'}`);
      _log(`Run fallido: ${data.errors?.[0]?.detail || 'Error'}`, 'error');
      stopSSE();
    }
  }

  function _updateCommandStatus(data) {
    const cmdEl = _panel?.querySelector(`#ot-cmd-${data.id}`);
    if (cmdEl) {
      const statusColor = data.status === 'succeeded' ? '#3fb950' :
                          data.status === 'failed' ? '#f85149' :
                          data.status === 'running' ? '#58a6ff' : '#8b949e';
      cmdEl.querySelector('.ot-cmd-status').style.color = statusColor;
      cmdEl.querySelector('.ot-cmd-status').textContent = data.status;
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — PROTOCOL PYTHON SDK CODE GENERATOR
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Generates real Python scripts compatible with Opentrons Python API v2.
  //   - opentrons >= 6.0 / apiLevel 2.16
  //   - protocol_api.ProtocolContext
  //   - Real labware load names from opentrons/shared-data
  //   - Real pipette model names (GEN2)
  //   - Proper tip tracking, aspiration/dispense/mix commands
  //
  // Each protocol template generates complete, executable Python code.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Config object for protocol generation.
   * @typedef {Object} ProtocolConfig
   * @property {string} name - Protocol name
   * @property {string} type - Protocol type (golden_gate|gibson|pcr|serial_dilution|normalization|cherry_pick|transformation)
   * @property {string} apiLevel - Opentrons API level (default '2.16')
   * @property {string} pipetteLeft - Left mount pipette (e.g. 'p20_single_gen2')
   * @property {string} pipetteRight - Right mount pipette (e.g. 'p300_single_gen2')
   * @property {Object} labware - Labware assignments per slot
   * @property {Object} params - Protocol-specific parameters
   */

  /**
   * Generate a complete Opentrons Python protocol from config.
   */
  function generateProtocol(config) {
    const type = config.type || 'golden_gate';
    const gen = PROTOCOL_GENERATORS[type];
    if (!gen) throw new Error(`Unknown protocol type: ${type}`);
    return gen(config);
  }

  // ── Protocol Header (shared) ──────────────────────────────────

  function _protocolHeader(config) {
    const name = config.name || 'SynBio-LLVM Protocol';
    const apiLevel = config.apiLevel || '2.16';
    const now = new Date().toISOString();

    return `"""
${name}
Generated by SynBio Studio — Opentrons Engine
Date: ${now}
Type: ${config.type || 'custom'}

This protocol is compatible with Opentrons OT-2 and Python API v2.
See: https://docs.opentrons.com/v2/
"""

from opentrons import protocol_api
from opentrons.types import Point

metadata = {
    'protocolName': '${_escPy(name)}',
    'author': 'SynBio Studio (auto-generated)',
    'description': '${_escPy(config.description || name)}',
    'apiLevel': '${apiLevel}'
}

`;
  }

  function _escPy(s) {
    return (s || '').replace(/'/g, "\\'").replace(/\n/g, '\\n');
  }

  // ── Golden Gate Assembly ──────────────────────────────────────

  function _genGoldenGate(config) {
    const p = config.params || {};
    const parts = p.parts || ['Promoter', 'RBS', 'CDS', 'Terminator'];
    const enzyme = p.enzyme || 'BsaI-HFv2';
    const rxnVol = p.reactionVolume || 20;
    const partVol = p.partVolume || 1;    // µL per part (~75 fmol at 20 ng/µL)
    const enzymeVol = p.enzymeVolume || 1;
    const ligaseVol = p.ligaseVolume || 1;
    const bufferVol = p.bufferVolume || 2; // 10× T4 Ligase Buffer
    const waterVol = rxnVol - bufferVol - (parts.length * partVol) - enzymeVol - ligaseVol;
    const numRxns = p.reactions || 1;

    const pipL = config.pipetteLeft || 'p20_single_gen2';
    const pipR = config.pipetteRight || 'p300_single_gen2';
    const tipL = p.tipRackLeft || 'opentrons_96_tiprack_20ul';
    const tipR = p.tipRackRight || 'opentrons_96_tiprack_300ul';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  Golden Gate Assembly Protocol
    #  Enzyme: ${enzyme}
    #  Parts: ${parts.length} (${parts.join(', ')})
    #  Reaction volume: ${rxnVol} µL × ${numRxns} reactions
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack_20 = protocol.load_labware('${tipL}', '1')
    tip_rack_300 = protocol.load_labware('${tipR}', '2')
    parts_plate = protocol.load_labware('${p.partsPlate || 'nest_96_wellplate_200ul_flat'}', '3')
    rxn_plate = protocol.load_labware('${p.rxnPlate || 'nest_96_wellplate_200ul_flat'}', '6')
    tube_rack = protocol.load_labware('${p.tubeRack || 'opentrons_24_tuberack_eppendorf_1.5ml_safelock_snapcap'}', '9')

    # ── Pipettes ─────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack_20])
    p300 = protocol.load_instrument('${pipR}', 'right', tip_racks=[tip_rack_300])

    # ── Reagent Positions (tube rack) ────────────────────────
    ${enzyme.toLowerCase().replace(/[^a-z0-9]/g, '_')} = tube_rack['A1']  # ${enzyme}
    t4_ligase = tube_rack['A2']       # T4 DNA Ligase
    ligase_buffer = tube_rack['A3']   # 10× T4 Ligase Buffer
    water = tube_rack['A4']           # Nuclease-free water

    # ── Part Positions (parts plate) ─────────────────────────
    # Each part is in sequential wells of the parts plate
    part_wells = [parts_plate.wells()[i] for i in range(${parts.length})]
`;

    // Add comments mapping parts to wells
    for (let i = 0; i < parts.length; i++) {
      const row = String.fromCharCode(65 + Math.floor(i / 12));
      const col = (i % 12) + 1;
      py += `    # part_wells[${i}] = ${row}${col} → ${parts[i]}\n`;
    }

    py += `
    # ── Assembly Reactions ───────────────────────────────────
    rxn_wells = rxn_plate.wells()[:${numRxns}]

    for i, rxn_well in enumerate(rxn_wells):
        protocol.comment(f'=== Reaction {{i+1}}/${numRxns} in {{rxn_well}} ===')

        # Step 1: Add 10× T4 Ligase Buffer (${bufferVol} µL)
        p20.transfer(${bufferVol}, ligase_buffer, rxn_well, new_tip='always')

`;

    if (waterVol > 0) {
      py += `        # Step 2: Add nuclease-free water (${waterVol.toFixed(1)} µL)
        p20.transfer(${waterVol.toFixed(1)}, water, rxn_well, new_tip='always')

`;
    }

    py += `        # Step 3: Add DNA parts (${partVol} µL each, ~75 fmol)
        for part_well in part_wells:
            p20.transfer(${partVol}, part_well, rxn_well, new_tip='always')

        # Step 4: Add ${enzyme} (${enzymeVol} µL)
        p20.transfer(${enzymeVol}, ${enzyme.toLowerCase().replace(/[^a-z0-9]/g, '_')}, rxn_well, new_tip='always')

        # Step 5: Add T4 DNA Ligase (${ligaseVol} µL)
        p20.transfer(${ligaseVol}, t4_ligase, rxn_well, new_tip='always')

        # Step 6: Mix gently (5 cycles, 10 µL)
        p20.pick_up_tip()
        p20.mix(5, 10, rxn_well)
        p20.drop_tip()

    # ── Post-protocol ────────────────────────────────────────
    # Transfer to thermocycler for ${enzyme} cycling:
    #   30 cycles: 37°C × 5 min → 16°C × 5 min
    #   Final: 60°C × 5 min (ligation) → 80°C × 10 min (inactivation)
    protocol.comment('Golden Gate assembly complete.')
    protocol.comment('Transfer plate to thermocycler for digest/ligation cycling.')
    protocol.set_rail_lights(True)
`;

    return py;
  }

  // ── Gibson Assembly ───────────────────────────────────────────

  function _genGibson(config) {
    const p = config.params || {};
    const fragments = p.fragments || ['Fragment_1', 'Fragment_2', 'Fragment_3'];
    const mmVol = p.masterMixVolume || 10;     // Gibson Assembly Master Mix (2×)
    const fragVol = p.fragmentVolume || 1;     // µL per fragment (equimolar ~50 fmol)
    const rxnVol = p.reactionVolume || 20;
    const waterVol = rxnVol - mmVol - (fragments.length * fragVol);
    const numRxns = p.reactions || 1;
    const pipL = config.pipetteLeft || 'p20_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  Gibson Assembly Protocol (NEB E2611)
    #  Fragments: ${fragments.length} (${fragments.join(', ')})
    #  2× Gibson Assembly Master Mix: ${mmVol} µL
    #  Reaction volume: ${rxnVol} µL × ${numRxns} reactions
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack = protocol.load_labware('opentrons_96_tiprack_20ul', '1')
    fragment_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')
    rxn_plate = protocol.load_labware('opentrons_96_aluminumblock_nest_wellplate_100ul', '6')
    tube_rack = protocol.load_labware('opentrons_24_tuberack_eppendorf_1.5ml_safelock_snapcap', '9')

    # ── Pipette ──────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack])

    # ── Reagents ─────────────────────────────────────────────
    gibson_mm = tube_rack['A1']    # 2× Gibson Assembly Master Mix (NEB E2611)
    water = tube_rack['A2']        # Nuclease-free water

    # ── Fragment Positions ───────────────────────────────────
    frag_wells = [fragment_plate.wells()[i] for i in range(${fragments.length})]
`;

    for (let i = 0; i < fragments.length; i++) {
      py += `    # frag_wells[${i}] → ${fragments[i]}\n`;
    }

    py += `
    # ── Assembly ─────────────────────────────────────────────
    rxn_wells = rxn_plate.wells()[:${numRxns}]

    for i, rxn_well in enumerate(rxn_wells):
        protocol.comment(f'Gibson reaction {{i+1}}/${numRxns}')

        # Keep plate on ice/aluminum block at 4°C

`;
    if (waterVol > 0) {
      py += `        # Water first (${waterVol.toFixed(1)} µL)
        p20.transfer(${waterVol.toFixed(1)}, water, rxn_well, new_tip='always')

`;
    }

    py += `        # Add fragments (${fragVol} µL each, ~50 fmol equimolar)
        for frag_well in frag_wells:
            p20.transfer(${fragVol}, frag_well, rxn_well, new_tip='always')

        # Add 2× Gibson Assembly Master Mix last (${mmVol} µL)
        p20.transfer(${mmVol}, gibson_mm, rxn_well, new_tip='always',
                     mix_after=(3, 10))

    # ── Incubation ───────────────────────────────────────────
    # Incubate at 50°C for 15–60 min (2–3 fragments: 15 min; 4–6: 60 min)
    protocol.comment('Gibson Assembly complete. Incubate at 50°C for 15-60 min.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  // ── PCR Setup ─────────────────────────────────────────────────

  function _genPCR(config) {
    const p = config.params || {};
    const reactions = p.reactions || 96;
    const mmVol = p.masterMixVolume || 18;
    const templateVol = p.templateVolume || 1;
    const primerFwdVol = p.primerFwdVolume || 0.5;
    const primerRevVol = p.primerRevVolume || 0.5;
    const totalVol = mmVol + templateVol + primerFwdVol + primerRevVol;
    const pipL = config.pipetteLeft || 'p20_single_gen2';
    const pipR = config.pipetteRight || 'p300_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  PCR Setup Protocol
    #  ${reactions} reactions × ${totalVol} µL each
    #  Master Mix: ${mmVol} µL | Template: ${templateVol} µL
    #  Primers: ${primerFwdVol} + ${primerRevVol} µL (Fwd+Rev)
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack_20 = protocol.load_labware('opentrons_96_tiprack_20ul', '1')
    tip_rack_300 = protocol.load_labware('opentrons_96_tiprack_300ul', '2')
    mm_trough = protocol.load_labware('nest_12_reservoir_15ml', '4')
    template_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '5')
    primer_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')
    pcr_plate = protocol.load_labware('nest_96_wellplate_100ul_pcr_full_skirt', '7')

    # ── Pipettes ─────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack_20])
    p300 = protocol.load_instrument('${pipR}', 'right', tip_racks=[tip_rack_300])

    # ── Reagents ─────────────────────────────────────────────
    master_mix = mm_trough.wells()[0]  # Channel A1: PCR Master Mix (+10% excess)

    # ── Step 1: Distribute Master Mix ────────────────────────
    protocol.comment('Distributing master mix...')
    p300.distribute(
        ${mmVol},
        master_mix,
        pcr_plate.wells()[:${reactions}],
        new_tip='once',
        disposal_volume=10,
        blow_out=True,
        blowout_location='source well'
    )

    # ── Step 2: Add Template DNA ─────────────────────────────
    protocol.comment('Transferring templates...')
    for i in range(${reactions}):
        p20.transfer(
            ${templateVol},
            template_plate.wells()[i],
            pcr_plate.wells()[i],
            new_tip='always',
            mix_after=(2, 5)
        )

    # ── Step 3: Add Primers (Fwd + Rev) ──────────────────────
    protocol.comment('Adding primers...')
    for i in range(${reactions}):
        # Forward primer
        p20.transfer(${primerFwdVol}, primer_plate.wells()[i], pcr_plate.wells()[i], new_tip='always')
        # Reverse primer (row offset: column 6 = reverse primers)
        rev_idx = i + 48 if i + 48 < 96 else i
        p20.transfer(${primerRevVol}, primer_plate.wells()[rev_idx], pcr_plate.wells()[i], new_tip='always')

    # ── Final ────────────────────────────────────────────────
    protocol.comment('PCR setup complete. Seal plate and transfer to thermocycler.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  // ── Serial Dilution ───────────────────────────────────────────

  function _genSerialDilution(config) {
    const p = config.params || {};
    const dilutions = p.dilutions || 8;
    const dilutionFactor = p.dilutionFactor || 10;
    const initialVol = p.initialVolume || 200;
    const transferVol = p.transferVolume || (initialVol / dilutionFactor);
    const diluentVol = initialVol - transferVol;
    const replicates = p.replicates || 12;
    const pipR = config.pipetteRight || 'p300_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  Serial Dilution Protocol
    #  ${dilutions} dilutions × ${replicates} replicates
    #  Dilution factor: 1:${dilutionFactor} (${transferVol} µL → ${initialVol} µL)
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack = protocol.load_labware('opentrons_96_tiprack_300ul', '1')
    reservoir = protocol.load_labware('nest_12_reservoir_15ml', '2')
    dilution_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')

    # ── Pipette ──────────────────────────────────────────────
    p300 = protocol.load_instrument('${pipR}', 'right', tip_racks=[tip_rack])

    # ── Reagents ─────────────────────────────────────────────
    diluent = reservoir.wells()[0]    # PBS / media / water
    samples = reservoir.wells()[1:]   # Up to 11 starting samples

    # ── Step 1: Pre-fill diluent ─────────────────────────────
    protocol.comment('Pre-filling diluent into dilution rows...')
    for col in range(${replicates}):
        # Fill rows B-H (dilution rows) with ${diluentVol} µL diluent
        dest_wells = [dilution_plate.wells_by_name()[f'{{row}}{{{col + 1}}}']
                      for row in 'BCDEFGH'[:${dilutions - 1}]]
        p300.distribute(
            ${diluentVol.toFixed(1)},
            diluent,
            dest_wells,
            new_tip='once',
            disposal_volume=10
        )

    # ── Step 2: Add starting samples to row A ────────────────
    protocol.comment('Adding starting samples to row A...')
    for col in range(min(${replicates}, len(samples))):
        p300.transfer(${initialVol}, samples[col],
                      dilution_plate.wells_by_name()[f'A{{{col + 1}}}'],
                      new_tip='always')

    # ── Step 3: Serial dilution A→B→C→...→H ──────────────────
    protocol.comment('Performing serial dilutions...')
    rows = 'ABCDEFGH'[:${dilutions}]
    for col in range(${replicates}):
        p300.pick_up_tip()
        for i in range(len(rows) - 1):
            src = dilution_plate.wells_by_name()[f'{{rows[i]}}{{{col + 1}}}']
            dst = dilution_plate.wells_by_name()[f'{{rows[i+1]}}{{{col + 1}}}']
            p300.transfer(${transferVol.toFixed(1)}, src, dst,
                          new_tip='never', mix_after=(3, ${Math.min(transferVol, 100).toFixed(0)}))
        # Remove excess from last well
        last = dilution_plate.wells_by_name()[f'{{rows[-1]}}{{{col + 1}}}']
        p300.aspirate(${transferVol.toFixed(1)}, last)
        p300.drop_tip()

    protocol.comment('Serial dilution complete.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  // ── DNA Normalization ─────────────────────────────────────────

  function _genNormalization(config) {
    const p = config.params || {};
    const targetConc = p.targetConcentration || 10; // ng/µL
    const targetVol = p.targetVolume || 50;         // µL final
    const numSamples = p.samples || 96;
    const pipL = config.pipetteLeft || 'p20_single_gen2';
    const pipR = config.pipetteRight || 'p300_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  DNA Normalization Protocol
    #  Target: ${targetConc} ng/µL in ${targetVol} µL
    #  Samples: ${numSamples}
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack_20 = protocol.load_labware('opentrons_96_tiprack_20ul', '1')
    tip_rack_300 = protocol.load_labware('opentrons_96_tiprack_300ul', '2')
    source_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')
    dest_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '6')
    reservoir = protocol.load_labware('nest_12_reservoir_15ml', '9')

    # ── Pipettes ─────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack_20])
    p300 = protocol.load_instrument('${pipR}', 'right', tip_racks=[tip_rack_300])

    water = reservoir.wells()[0]

    # ── Sample concentrations (ng/µL) from plate reader ──────
    # Replace this list with actual Nanodrop/Qubit readings
    concentrations = [
        # Row A: wells A1-A12
        50.0, 75.2, 30.1, 120.5, 45.0, 88.3, 62.1, 95.4, 28.7, 110.0, 55.5, 40.2,
        # Row B: ...
        68.0, 42.5, 91.3, 35.8, 150.0, 72.6, 58.3, 81.0, 44.2, 63.7, 99.1, 37.5,
        # (truncated — fill with all ${numSamples} concentration values)
    ] + [50.0] * max(0, ${numSamples} - 24)  # Pad with default

    target_ng_ul = ${targetConc}
    target_vol = ${targetVol}

    protocol.comment('Starting DNA normalization...')

    for i in range(${numSamples}):
        conc = concentrations[i] if i < len(concentrations) else 50.0

        if conc <= 0:
            protocol.comment(f'Skipping well {{i+1}}: no DNA detected')
            continue

        # Calculate volumes: C1×V1 = C2×V2
        dna_vol = round((target_ng_ul * target_vol) / conc, 1)
        dna_vol = min(dna_vol, target_vol)  # Can't exceed total volume
        dna_vol = max(dna_vol, 1.0)         # Minimum pipettable volume
        water_vol = round(target_vol - dna_vol, 1)
        water_vol = max(water_vol, 0)

        src = source_plate.wells()[i]
        dst = dest_plate.wells()[i]

        # Add water first (larger volume = more accurate)
        if water_vol >= 20:
            p300.transfer(water_vol, water, dst, new_tip='always')
        elif water_vol > 0:
            p20.transfer(water_vol, water, dst, new_tip='always')

        # Add DNA
        if dna_vol >= 20:
            p300.transfer(dna_vol, src, dst, new_tip='always', mix_after=(3, min(30, target_vol * 0.6)))
        else:
            p20.transfer(dna_vol, src, dst, new_tip='always', mix_after=(3, min(15, target_vol * 0.6)))

    protocol.comment('Normalization complete.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  // ── Cherry Picking ────────────────────────────────────────────

  function _genCherryPick(config) {
    const p = config.params || {};
    const picks = p.picks || [
      { src: 'A1', dst: 'A1', vol: 5 },
      { src: 'B4', dst: 'A2', vol: 5 },
      { src: 'D7', dst: 'A3', vol: 5 },
      { src: 'H12', dst: 'A4', vol: 5 },
    ];
    const pipL = config.pipetteLeft || 'p20_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  Cherry Picking Protocol
    #  ${picks.length} transfers (each with fresh tip)
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack = protocol.load_labware('opentrons_96_tiprack_20ul', '1')
    source_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')
    dest_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '6')

    # ── Pipette ──────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack])

    # ── Cherry Pick Transfers ────────────────────────────────
    # Each transfer uses a new tip to prevent cross-contamination
    transfers = [
`;

    for (const pick of picks) {
      py += `        {'src': '${pick.src}', 'dst': '${pick.dst}', 'vol': ${pick.vol}},\n`;
    }

    py += `    ]

    protocol.comment(f'Cherry picking: {len(transfers)} transfers')

    for t in transfers:
        p20.transfer(
            t['vol'],
            source_plate.wells_by_name()[t['src']],
            dest_plate.wells_by_name()[t['dst']],
            new_tip='always'
        )

    protocol.comment('Cherry picking complete.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  // ── Transformation ────────────────────────────────────────────

  function _genTransformation(config) {
    const p = config.params || {};
    const numRxns = p.reactions || 8;
    const dnaVol = p.dnaVolume || 2;
    const cellVol = p.cellVolume || 50;
    const socVol = p.socVolume || 200;
    const pipL = config.pipetteLeft || 'p20_single_gen2';
    const pipR = config.pipetteRight || 'p300_single_gen2';

    let py = _protocolHeader(config);
    py += `
def run(protocol: protocol_api.ProtocolContext):
    # ═══════════════════════════════════════════════════════════
    #  Bacterial Transformation Protocol
    #  ${numRxns} reactions
    #  DNA: ${dnaVol} µL | Competent cells: ${cellVol} µL | SOC: ${socVol} µL
    # ═══════════════════════════════════════════════════════════

    # ── Labware ──────────────────────────────────────────────
    tip_rack_20 = protocol.load_labware('opentrons_96_tiprack_20ul', '1')
    tip_rack_300 = protocol.load_labware('opentrons_96_tiprack_300ul', '2')
    dna_plate = protocol.load_labware('nest_96_wellplate_200ul_flat', '3')
    cell_rack = protocol.load_labware('opentrons_24_tuberack_eppendorf_1.5ml_safelock_snapcap', '6')
    rxn_plate = protocol.load_labware(
        'opentrons_96_aluminumblock_nest_wellplate_100ul', '9')  # On ice/aluminum block
    tube_rack = protocol.load_labware('opentrons_24_tuberack_eppendorf_1.5ml_safelock_snapcap', '10')

    # ── Pipettes ─────────────────────────────────────────────
    p20 = protocol.load_instrument('${pipL}', 'left', tip_racks=[tip_rack_20])
    p300 = protocol.load_instrument('${pipR}', 'right', tip_racks=[tip_rack_300])

    # ── Reagents ─────────────────────────────────────────────
    competent_cells = cell_rack['A1']  # Aliquoted competent cells (on ice)
    soc_media = tube_rack['A1']        # SOC recovery media (RT)

    # ── Step 1: Aliquot competent cells ──────────────────────
    # IMPORTANT: Keep cells cold — work quickly
    protocol.comment('KEEP ON ICE — Aliquoting competent cells...')
    rxn_wells = rxn_plate.wells()[:${numRxns}]

    for well in rxn_wells:
        p300.transfer(${cellVol}, competent_cells, well, new_tip='always',
                      blow_out=True, blowout_location='destination well')

    # ── Step 2: Add DNA to cells ─────────────────────────────
    protocol.comment('Adding DNA to competent cells (keep on ice)...')
    for i, well in enumerate(rxn_wells):
        p20.transfer(${dnaVol}, dna_plate.wells()[i], well,
                     new_tip='always', mix_after=(2, 5))

    # ── Step 3: Incubation note ──────────────────────────────
    # Manual step: Incubate on ice 30 min → 42°C heat shock 45 sec → ice 2 min
    protocol.comment('*** MANUAL: Ice 30 min → 42°C heat shock 45 sec → Ice 2 min ***')
    protocol.pause('Perform heat shock, then resume.')

    # ── Step 4: Add SOC media ────────────────────────────────
    protocol.comment('Adding SOC recovery media...')
    for well in rxn_wells:
        p300.transfer(${socVol}, soc_media, well, new_tip='always')

    # ── Post-protocol ────────────────────────────────────────
    # Incubate at 37°C × 1 hr with shaking (250 rpm)
    # Then plate on selective media
    protocol.comment('Transformation complete. Incubate 37°C 1hr, then plate.')
    protocol.set_rail_lights(True)
`;
    return py;
  }

  /** Registry of all protocol generators */
  const PROTOCOL_GENERATORS = {
    golden_gate: _genGoldenGate,
    gibson: _genGibson,
    pcr: _genPCR,
    serial_dilution: _genSerialDilution,
    normalization: _genNormalization,
    cherry_pick: _genCherryPick,
    transformation: _genTransformation,
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — LABWARE & PIPETTE DEFINITIONS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // From opentrons/shared-data — real labware load names.
  // https://github.com/Opentrons/opentrons/tree/edge/shared-data/labware
  // ═══════════════════════════════════════════════════════════════════════════

  const LABWARE = {
    tipRacks: [
      { loadName: 'opentrons_96_tiprack_10ul', name: 'Opentrons 96 Tip Rack 10 µL', volume: 10 },
      { loadName: 'opentrons_96_tiprack_20ul', name: 'Opentrons 96 Tip Rack 20 µL', volume: 20 },
      { loadName: 'opentrons_96_tiprack_300ul', name: 'Opentrons 96 Tip Rack 300 µL', volume: 300 },
      { loadName: 'opentrons_96_tiprack_1000ul', name: 'Opentrons 96 Tip Rack 1000 µL', volume: 1000 },
      { loadName: 'opentrons_96_filtertiprack_20ul', name: 'Opentrons 96 Filter Tip 20 µL', volume: 20 },
      { loadName: 'opentrons_96_filtertiprack_200ul', name: 'Opentrons 96 Filter Tip 200 µL', volume: 200 },
      { loadName: 'opentrons_96_filtertiprack_1000ul', name: 'Opentrons 96 Filter Tip 1000 µL', volume: 1000 },
    ],
    wellPlates: [
      { loadName: 'nest_96_wellplate_200ul_flat', name: 'NEST 96 Well Plate 200 µL Flat', wells: 96 },
      { loadName: 'nest_96_wellplate_100ul_pcr_full_skirt', name: 'NEST 96 Well PCR Full Skirt', wells: 96 },
      { loadName: 'corning_96_wellplate_360ul_flat', name: 'Corning 96 Well Plate 360 µL', wells: 96 },
      { loadName: 'corning_384_wellplate_112ul_flat', name: 'Corning 384 Well Plate', wells: 384 },
      { loadName: 'biorad_96_wellplate_200ul_pcr', name: 'Bio-Rad 96 Well PCR Plate', wells: 96 },
      { loadName: 'usascientific_96_wellplate_2.4ml_deep', name: 'USA Scientific 96 Deep Well 2.4 mL', wells: 96 },
    ],
    reservoirs: [
      { loadName: 'nest_12_reservoir_15ml', name: 'NEST 12 Well Reservoir 15 mL', wells: 12 },
      { loadName: 'nest_1_reservoir_195ml', name: 'NEST 1 Well Reservoir 195 mL', wells: 1 },
      { loadName: 'agilent_1_reservoir_290ml', name: 'Agilent 1 Well Reservoir 290 mL', wells: 1 },
    ],
    tubeRacks: [
      { loadName: 'opentrons_24_tuberack_eppendorf_1.5ml_safelock_snapcap', name: 'Opentrons 24 Tube Rack Eppendorf 1.5 mL', wells: 24 },
      { loadName: 'opentrons_24_tuberack_nest_1.5ml_snapcap', name: 'Opentrons 24 Tube Rack NEST 1.5 mL', wells: 24 },
      { loadName: 'opentrons_24_tuberack_eppendorf_2ml_safelock_snapcap', name: 'Opentrons 24 Tube Rack 2 mL', wells: 24 },
      { loadName: 'opentrons_15_tuberack_falcon_15ml_conical', name: 'Opentrons 15 Tube Rack Falcon 15 mL', wells: 15 },
      { loadName: 'opentrons_6_tuberack_falcon_50ml_conical', name: 'Opentrons 6 Tube Rack Falcon 50 mL', wells: 6 },
    ],
    aluminumBlocks: [
      { loadName: 'opentrons_96_aluminumblock_nest_wellplate_100ul', name: 'Aluminum Block + NEST 100 µL', wells: 96 },
      { loadName: 'opentrons_24_aluminumblock_nest_1.5ml_snapcap', name: 'Aluminum Block + NEST 1.5 mL', wells: 24 },
    ],
    modules: [
      { loadName: 'thermocyclerModuleV2', name: 'Thermocycler Module GEN2', type: 'thermocycler', slots: [7, 8, 10, 11] },
      { loadName: 'temperatureModuleV2', name: 'Temperature Module GEN2', type: 'temperature', slots: [1] },
      { loadName: 'magneticModuleV2', name: 'Magnetic Module GEN2', type: 'magnetic', slots: [1] },
      { loadName: 'heaterShakerModuleV1', name: 'Heater-Shaker Module', type: 'heaterShaker', slots: [1] },
    ],
  };

  const PIPETTES = {
    'p20_single_gen2':   { name: 'P20 Single-Channel GEN2', min: 1, max: 20, channels: 1 },
    'p300_single_gen2':  { name: 'P300 Single-Channel GEN2', min: 20, max: 300, channels: 1 },
    'p1000_single_gen2': { name: 'P1000 Single-Channel GEN2', min: 100, max: 1000, channels: 1 },
    'p20_multi_gen2':    { name: 'P20 8-Channel GEN2', min: 1, max: 20, channels: 8 },
    'p300_multi_gen2':   { name: 'P300 8-Channel GEN2', min: 20, max: 300, channels: 8 },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — OT-2 DECK MAP SVG RENDERER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // OT-2 deck layout: 11 slots + fixed trash (slot 12)
  //
  //   ┌─────┬─────┬─────┐
  //   │ 10  │ 11  │ TRASH│
  //   ├─────┼─────┼─────┤
  //   │  7  │  8  │  9  │
  //   ├─────┼─────┼─────┤
  //   │  4  │  5  │  6  │
  //   ├─────┼─────┼─────┤
  //   │  1  │  2  │  3  │
  //   └─────┴─────┴─────┘
  //     (front of robot)
  //
  // ═══════════════════════════════════════════════════════════════════════════

  const DECK_SLOTS = [
    { num: 1,  x: 0, y: 3 }, { num: 2,  x: 1, y: 3 }, { num: 3,  x: 2, y: 3 },
    { num: 4,  x: 0, y: 2 }, { num: 5,  x: 1, y: 2 }, { num: 6,  x: 2, y: 2 },
    { num: 7,  x: 0, y: 1 }, { num: 8,  x: 1, y: 1 }, { num: 9,  x: 2, y: 1 },
    { num: 10, x: 0, y: 0 }, { num: 11, x: 1, y: 0 }, { num: 12, x: 2, y: 0 },
  ];

  /**
   * Render OT-2 deck map as SVG.
   * @param {Object} deckConfig - Map of slot numbers to labware info
   */
  function renderDeckMap(deckConfig = {}) {
    const slotW = 100, slotH = 70, pad = 6, margin = 30;
    const width = 3 * (slotW + pad) + margin * 2 - pad;
    const height = 4 * (slotH + pad) + margin * 2 - pad + 20;

    const LABWARE_COLORS = {
      tipRack: '#58a6ff',
      wellPlate: '#3fb950',
      reservoir: '#d29922',
      tubeRack: '#bc8cff',
      aluminumBlock: '#f0883e',
      module: '#f85149',
      trash: '#484f58',
    };

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="ot-deck-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="8"/>`;

    // Title
    svg += `<text x="${width / 2}" y="16" fill="#6e7681" font-size="10" text-anchor="middle" font-family="'Segoe UI',sans-serif">OT-2 Deck Layout (front ↓)</text>`;

    for (const slot of DECK_SLOTS) {
      const sx = margin + slot.x * (slotW + pad);
      const sy = margin + slot.y * (slotH + pad);

      const info = deckConfig[slot.num];
      const isTrash = slot.num === 12;
      const label = isTrash ? 'TRASH' : (info?.shortName || `Slot ${slot.num}`);
      const color = isTrash ? LABWARE_COLORS.trash : (info?.color || '#21262d');
      const strokeColor = isTrash ? '#484f58' : (info ? color : '#30363d');
      const fillColor = isTrash ? '#161b22' : (info ? `${color}22` : '#0d1117');

      // Slot rectangle
      svg += `<rect x="${sx}" y="${sy}" width="${slotW}" height="${slotH}" ` +
             `fill="${fillColor}" stroke="${strokeColor}" stroke-width="1.5" rx="4"/>`;

      // Slot number
      svg += `<text x="${sx + 5}" y="${sy + 12}" fill="#6e7681" font-size="9" font-family="'Segoe UI',sans-serif">${slot.num}</text>`;

      // Labware name
      if (info || isTrash) {
        const lines = _wrapText(label, 14);
        lines.forEach((line, i) => {
          svg += `<text x="${sx + slotW / 2}" y="${sy + 30 + i * 12}" fill="${isTrash ? '#484f58' : color}" ` +
                 `font-size="9" text-anchor="middle" font-family="'Segoe UI',sans-serif" font-weight="600">${line}</text>`;
        });
      }

      // Type icon
      if (info?.icon) {
        svg += `<text x="${sx + slotW - 12}" y="${sy + 14}" font-size="11">${info.icon}</text>`;
      }
    }

    // Pipette labels
    svg += `<text x="${margin - 5}" y="${height - 5}" fill="#484f58" font-size="8" font-family="'Segoe UI',sans-serif">L mount</text>`;
    svg += `<text x="${width - margin - 30}" y="${height - 5}" fill="#484f58" font-size="8" font-family="'Segoe UI',sans-serif">R mount</text>`;

    svg += '</svg>';
    return svg;
  }

  function _wrapText(text, maxLen) {
    if (text.length <= maxLen) return [text];
    const words = text.split(/[\s-]+/);
    const lines = [];
    let line = '';
    for (const w of words) {
      if ((line + ' ' + w).trim().length > maxLen) { lines.push(line.trim()); line = w; }
      else line = (line + ' ' + w).trim();
    }
    if (line) lines.push(line);
    return lines.slice(0, 3);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — PROTOCOL TEMPLATES
  // ═══════════════════════════════════════════════════════════════════════════

  const PROTOCOL_TEMPLATES = {
    golden_gate: {
      name: 'Golden Gate Assembly',
      desc: 'Ensamblaje de múltiples partes DNA usando cortes BsaI y T4 Ligasa',
      icon: '🧬',
      params: {
        parts: ['pJ23100 (Promoter)', 'B0034 (RBS)', 'GFP (CDS)', 'B0015 (Terminator)'],
        enzyme: 'BsaI-HFv2',
        reactionVolume: 20,
        partVolume: 1,
        enzymeVolume: 1,
        ligaseVolume: 1,
        bufferVolume: 2,
        reactions: 3,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        2: { shortName: 'Tip Rack 300µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'Parts Plate', icon: '🧫', color: '#3fb950' },
        6: { shortName: 'Reaction Plate', icon: '🧫', color: '#3fb950' },
        9: { shortName: 'Tube Rack', icon: '🧪', color: '#bc8cff' },
      },
    },
    gibson: {
      name: 'Gibson Assembly',
      desc: 'Ensamblaje isotérmico de fragmentos con overlaps (NEB E2611)',
      icon: '🔗',
      params: {
        fragments: ['Backbone (linearized)', 'Insert_1', 'Insert_2'],
        masterMixVolume: 10,
        fragmentVolume: 2,
        reactionVolume: 20,
        reactions: 4,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'Fragment Plate', icon: '🧫', color: '#3fb950' },
        6: { shortName: 'Rxn Plate (Al block)', icon: '🧫', color: '#f0883e' },
        9: { shortName: 'Tube Rack', icon: '🧪', color: '#bc8cff' },
      },
    },
    pcr: {
      name: 'PCR Setup',
      desc: 'Distribución de master mix + templates + primers para 96 reacciones',
      icon: '🔬',
      params: {
        reactions: 96,
        masterMixVolume: 18,
        templateVolume: 1,
        primerFwdVolume: 0.5,
        primerRevVolume: 0.5,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        2: { shortName: 'Tip Rack 300µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'Primer Plate', icon: '🧫', color: '#3fb950' },
        4: { shortName: 'MM Reservoir', icon: '🫙', color: '#d29922' },
        5: { shortName: 'Template Plate', icon: '🧫', color: '#3fb950' },
        7: { shortName: 'PCR Plate', icon: '🧫', color: '#f0883e' },
      },
    },
    serial_dilution: {
      name: 'Dilución Seriada',
      desc: 'Dilución 1:10 en 8 filas × 12 columnas',
      icon: '📐',
      params: {
        dilutions: 8,
        dilutionFactor: 10,
        initialVolume: 200,
        replicates: 12,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 300µL', icon: '📦', color: '#58a6ff' },
        2: { shortName: 'Diluent Reservoir', icon: '🫙', color: '#d29922' },
        3: { shortName: 'Dilution Plate', icon: '🧫', color: '#3fb950' },
      },
    },
    normalization: {
      name: 'Normalización DNA',
      desc: 'Normalizar concentración de DNA a 10 ng/µL en 50 µL',
      icon: '⚖️',
      params: {
        targetConcentration: 10,
        targetVolume: 50,
        samples: 96,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        2: { shortName: 'Tip Rack 300µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'Source Plate', icon: '🧫', color: '#3fb950' },
        6: { shortName: 'Dest Plate', icon: '🧫', color: '#3fb950' },
        9: { shortName: 'Water Reservoir', icon: '🫙', color: '#d29922' },
      },
    },
    cherry_pick: {
      name: 'Cherry Picking',
      desc: 'Transferencia selectiva de pozos específicos',
      icon: '🍒',
      params: {
        picks: [
          { src: 'A1', dst: 'A1', vol: 5 },
          { src: 'B4', dst: 'A2', vol: 5 },
          { src: 'D7', dst: 'A3', vol: 5 },
          { src: 'F2', dst: 'A4', vol: 10 },
          { src: 'H12', dst: 'A5', vol: 5 },
        ],
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'Source Plate', icon: '🧫', color: '#3fb950' },
        6: { shortName: 'Dest Plate', icon: '🧫', color: '#3fb950' },
      },
    },
    transformation: {
      name: 'Transformación Bacteriana',
      desc: 'Protocolo de transformación: cells + DNA + heat shock + SOC',
      icon: '🦠',
      params: {
        reactions: 8,
        dnaVolume: 2,
        cellVolume: 50,
        socVolume: 200,
      },
      deckLayout: {
        1: { shortName: 'Tip Rack 20µL', icon: '📦', color: '#58a6ff' },
        2: { shortName: 'Tip Rack 300µL', icon: '📦', color: '#58a6ff' },
        3: { shortName: 'DNA Plate', icon: '🧫', color: '#3fb950' },
        6: { shortName: 'Cell Rack', icon: '🧪', color: '#bc8cff' },
        9: { shortName: 'Rxn Plate (ice)', icon: '🧫', color: '#f0883e' },
        10: { shortName: 'SOC Tubes', icon: '🧪', color: '#bc8cff' },
      },
    },
  };


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — RUN MONITOR & COMMAND QUEUE VIEWER
  // ═══════════════════════════════════════════════════════════════════════════

  function renderCommandQueue(commands) {
    if (!commands || commands.length === 0) return '<p class="ot-muted">Sin comandos</p>';

    let html = '<div class="ot-cmd-queue">';
    for (const cmd of commands) {
      const statusColor = cmd.status === 'succeeded' ? '#3fb950' :
                          cmd.status === 'failed' ? '#f85149' :
                          cmd.status === 'running' ? '#58a6ff' :
                          cmd.status === 'queued' ? '#d29922' : '#484f58';
      const cmdType = cmd.commandType || cmd.command?.commandType || '?';
      const params = cmd.params || cmd.command?.params || {};

      let desc = cmdType;
      if (cmdType === 'aspirate' || cmdType === 'dispense') {
        desc = `${cmdType} ${params.volume || '?'} µL → ${params.wellName || '?'}`;
      } else if (cmdType === 'pickUpTip' || cmdType === 'dropTip') {
        desc = cmdType === 'pickUpTip' ? 'Pick up tip' : 'Drop tip';
      } else if (cmdType === 'moveToWell') {
        desc = `Move to ${params.wellName || '?'}`;
      } else if (cmdType === 'comment') {
        desc = `💬 ${params.message || ''}`;
      }

      html += `<div class="ot-cmd-item" id="ot-cmd-${cmd.id || ''}">
        <span class="ot-cmd-status" style="color:${statusColor}">●</span>
        <span class="ot-cmd-desc">${desc}</span>
        <span class="ot-cmd-time">${cmd.startedAt ? new Date(cmd.startedAt).toLocaleTimeString() : ''}</span>
      </div>`;
    }
    html += '</div>';
    return html;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _currentTemplate = 'golden_gate';

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'opentrons-panel';
    _panel.className = 'ot-panel';
    _panel.innerHTML = `
      <div class="ot-header">
        <span class="ot-title">🤖 Opentrons OT-2 — Integración de Laboratorio</span>
        <div class="ot-toolbar">
          <div class="ot-tab-group">
            <button class="ot-tab active" data-tab="connection">Conexión</button>
            <button class="ot-tab" data-tab="protocol">Protocolo</button>
            <button class="ot-tab" data-tab="monitor">Monitor</button>
            <button class="ot-tab" data-tab="code">Código Python</button>
          </div>
          <button class="ot-close" id="ot-close">✕</button>
        </div>
      </div>
      <div class="ot-body">

        <!-- Connection Tab -->
        <div class="ot-tab-content active" id="ot-tc-connection">
          <div class="ot-main">
            <div class="ot-conn-form">
              <div class="ot-form-row">
                <label>Robot IP</label>
                <input id="ot-ip" class="ot-input" type="text" placeholder="192.168.1.10" value="192.168.1.10" spellcheck="false"/>
                <label>Puerto</label>
                <input id="ot-port" class="ot-input ot-input-sm" type="number" value="31950" min="1" max="65535"/>
                <button class="ot-btn ot-btn-primary" id="ot-btn-connect">🔌 Conectar</button>
                <button class="ot-btn" id="ot-btn-disconnect" disabled>✕ Desconectar</button>
              </div>
              <div class="ot-form-row">
                <button class="ot-btn" id="ot-btn-home">🏠 Home</button>
                <button class="ot-btn" id="ot-btn-lights-on">💡 Luces On</button>
                <button class="ot-btn" id="ot-btn-lights-off">🌑 Luces Off</button>
                <button class="ot-btn" id="ot-btn-refresh">🔄 Refresh</button>
              </div>
            </div>
            <div id="ot-deck-container" class="ot-deck-container">
              <div class="ot-empty-msg"><div class="ot-empty-icon">🤖</div><p>Conecta a un robot OT-2 para ver el deck layout</p></div>
            </div>
          </div>
          <div class="ot-sidebar">
            <div class="ot-section">
              <div class="ot-section-head">Estado del Robot</div>
              <div id="ot-health-info" class="ot-info-body"><p class="ot-muted">Sin conexión</p></div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Pipetas</div>
              <div id="ot-pipette-info" class="ot-info-body"><p class="ot-muted">—</p></div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Módulos</div>
              <div id="ot-module-info" class="ot-info-body"><p class="ot-muted">—</p></div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Protocolos en Robot</div>
              <div id="ot-protocol-list" class="ot-info-body"><p class="ot-muted">—</p></div>
            </div>
          </div>
        </div>

        <!-- Protocol Tab -->
        <div class="ot-tab-content" id="ot-tc-protocol">
          <div class="ot-main">
            <div class="ot-proto-form">
              <div class="ot-form-row">
                <label>Protocolo</label>
                <select id="ot-proto-select" class="ot-select"></select>
                <label>Pipeta L</label>
                <select id="ot-pip-left" class="ot-select"></select>
                <label>Pipeta R</label>
                <select id="ot-pip-right" class="ot-select"></select>
              </div>
              <div class="ot-form-row">
                <label>Nombre</label>
                <input id="ot-proto-name" class="ot-input" placeholder="Mi protocolo" spellcheck="false"/>
                <button class="ot-btn ot-btn-primary" id="ot-btn-generate">⚡ Generar Python</button>
                <button class="ot-btn" id="ot-btn-upload">📤 Subir a OT-2</button>
                <button class="ot-btn" id="ot-btn-download">⬇ Descargar .py</button>
              </div>
            </div>
            <div id="ot-proto-deck" class="ot-deck-container"></div>
            <div class="ot-proto-params">
              <div class="ot-section-head">Parámetros del Protocolo</div>
              <div id="ot-proto-params-body" class="ot-params-grid"></div>
            </div>
          </div>
          <div class="ot-sidebar">
            <div class="ot-section">
              <div class="ot-section-head">Info del Protocolo</div>
              <div id="ot-proto-info" class="ot-info-body"><p class="ot-muted">Selecciona un protocolo</p></div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Estimaciones</div>
              <div id="ot-proto-estimates" class="ot-info-body"></div>
            </div>
          </div>
        </div>

        <!-- Monitor Tab -->
        <div class="ot-tab-content" id="ot-tc-monitor">
          <div class="ot-main">
            <div class="ot-form-row ot-run-controls">
              <select id="ot-run-select" class="ot-select"><option value="">— Seleccionar run —</option></select>
              <button class="ot-btn ot-btn-primary" id="ot-btn-play">▶ Play</button>
              <button class="ot-btn" id="ot-btn-pause">⏸ Pause</button>
              <button class="ot-btn ot-btn-danger" id="ot-btn-stop">⏹ Stop</button>
              <button class="ot-btn" id="ot-btn-refresh-runs">🔄</button>
            </div>
            <div id="ot-run-progress" class="ot-run-progress"></div>
            <div id="ot-cmd-container" class="ot-cmd-container">
              <div class="ot-empty-msg"><p>Inicia un run para ver el progreso en tiempo real (SSE)</p></div>
            </div>
          </div>
          <div class="ot-sidebar">
            <div class="ot-section">
              <div class="ot-section-head">Estado del Run</div>
              <div id="ot-run-info" class="ot-info-body"><p class="ot-muted">Sin run activo</p></div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Log</div>
              <div id="ot-run-log" class="ot-info-body ot-log"></div>
            </div>
          </div>
        </div>

        <!-- Code Tab -->
        <div class="ot-tab-content" id="ot-tc-code">
          <div class="ot-main ot-code-main">
            <textarea id="ot-code-editor" class="ot-code-editor" spellcheck="false" placeholder="# Genera un protocolo o pega código Python aquí..."></textarea>
          </div>
          <div class="ot-sidebar">
            <div class="ot-section">
              <div class="ot-section-head">Acciones</div>
              <div class="ot-info-body">
                <button class="ot-btn ot-btn-primary ot-btn-full" id="ot-btn-upload-code">📤 Subir a OT-2</button>
                <button class="ot-btn ot-btn-full" id="ot-btn-download-code">⬇ Descargar .py</button>
                <button class="ot-btn ot-btn-full" id="ot-btn-validate">✅ Validar sintaxis</button>
                <button class="ot-btn ot-btn-full" id="ot-btn-copy-code">📋 Copiar al clipboard</button>
              </div>
            </div>
            <div class="ot-section">
              <div class="ot-section-head">Referencia API</div>
              <div class="ot-info-body">
                <p class="ot-muted">Python API v2 (apiLevel 2.16)</p>
                <p class="ot-muted" style="font-size:9px">protocol_api.ProtocolContext</p>
                <p class="ot-muted" style="font-size:9px">p20.transfer(vol, src, dst)</p>
                <p class="ot-muted" style="font-size:9px">p300.distribute(vol, src, dsts)</p>
                <p class="ot-muted" style="font-size:9px">p20.pick_up_tip() / drop_tip()</p>
                <p class="ot-muted" style="font-size:9px">p20.aspirate(vol, well)</p>
                <p class="ot-muted" style="font-size:9px">p20.dispense(vol, well)</p>
                <p class="ot-muted" style="font-size:9px">p20.mix(reps, vol, well)</p>
              </div>
            </div>
          </div>
        </div>

      </div>
      <div class="ot-statusbar">
        <span id="ot-status">Desconectado — Introduce IP del robot OT-2</span>
        <span id="ot-conn-indicator" class="ot-conn-off">●</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _populateSelects();
    _bindPanelEvents();
    _switchTemplate('golden_gate');
  }

  function _populateSelects() {
    // Protocol select
    const protoSel = _panel.querySelector('#ot-proto-select');
    for (const [key, tmpl] of Object.entries(PROTOCOL_TEMPLATES)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = `${tmpl.icon} ${tmpl.name}`;
      protoSel.appendChild(opt);
    }

    // Pipette selects
    for (const selId of ['#ot-pip-left', '#ot-pip-right']) {
      const sel = _panel.querySelector(selId);
      for (const [key, pip] of Object.entries(PIPETTES)) {
        const opt = document.createElement('option');
        opt.value = key;
        opt.textContent = pip.name;
        sel.appendChild(opt);
      }
      // Default values
      if (selId === '#ot-pip-left') sel.value = 'p20_single_gen2';
      else sel.value = 'p300_single_gen2';
    }
  }

  function _bindPanelEvents() {
    // Close
    _panel.querySelector('#ot-close').addEventListener('click', hide);

    // Tabs
    _panel.querySelectorAll('.ot-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.ot-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.ot-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#ot-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Connection
    _panel.querySelector('#ot-btn-connect').addEventListener('click', async () => {
      const ip = _panel.querySelector('#ot-ip').value.trim();
      const port = parseInt(_panel.querySelector('#ot-port').value) || DEFAULT_PORT;
      if (!ip) { _setStatus('Introduce una IP válida'); return; }
      await connect(ip, port);
    });

    _panel.querySelector('#ot-btn-disconnect').addEventListener('click', disconnect);

    // Robot controls
    _panel.querySelector('#ot-btn-home').addEventListener('click', async () => {
      if (!_conn.connected) { _setStatus('No conectado'); return; }
      _setStatus('Homing robot...');
      try {
        await homeRobot();
        _setStatus('Robot en posición home ✓');
      } catch (e) { _setStatus(`Home error: ${e.message}`); }
    });

    _panel.querySelector('#ot-btn-lights-on').addEventListener('click', async () => {
      if (!_conn.connected) return;
      try { await setLights(true); _setStatus('Luces encendidas ✓'); } catch (e) { _setStatus(e.message); }
    });

    _panel.querySelector('#ot-btn-lights-off').addEventListener('click', async () => {
      if (!_conn.connected) return;
      try { await setLights(false); _setStatus('Luces apagadas ✓'); } catch (e) { _setStatus(e.message); }
    });

    _panel.querySelector('#ot-btn-refresh').addEventListener('click', () => _refreshPanelState());

    // Protocol template selection
    _panel.querySelector('#ot-proto-select').addEventListener('change', (e) => {
      _switchTemplate(e.target.value);
    });

    // Generate protocol
    _panel.querySelector('#ot-btn-generate').addEventListener('click', _doGenerate);
    _panel.querySelector('#ot-btn-upload').addEventListener('click', _doUpload);
    _panel.querySelector('#ot-btn-download').addEventListener('click', _doDownloadFromTemplate);

    // Code tab actions
    _panel.querySelector('#ot-btn-upload-code').addEventListener('click', async () => {
      const code = _panel.querySelector('#ot-code-editor').value;
      if (!code.trim()) { _setStatus('No hay código para subir'); return; }
      if (!_conn.connected) { _setStatus('No conectado al robot'); return; }
      _setStatus('Subiendo protocolo...');
      try {
        const result = await uploadProtocol(code, 'synbio_protocol.py');
        _setStatus(`Protocolo subido: ${result.data?.id?.slice(0, 8) || 'OK'} ✓`);
      } catch (e) { _setStatus(`Upload error: ${e.message}`); }
    });

    _panel.querySelector('#ot-btn-download-code').addEventListener('click', () => {
      const code = _panel.querySelector('#ot-code-editor').value;
      if (!code.trim()) return;
      _downloadPyFile(code, 'synbio_protocol.py');
    });

    _panel.querySelector('#ot-btn-validate').addEventListener('click', () => {
      const code = _panel.querySelector('#ot-code-editor').value;
      _validatePython(code);
    });

    _panel.querySelector('#ot-btn-copy-code').addEventListener('click', () => {
      const code = _panel.querySelector('#ot-code-editor').value;
      navigator.clipboard.writeText(code).then(() => _setStatus('Código copiado al clipboard ✓'));
    });

    // Run controls
    _panel.querySelector('#ot-btn-play').addEventListener('click', async () => {
      const runId = _panel.querySelector('#ot-run-select').value;
      if (!runId) { _setStatus('Selecciona un run'); return; }
      try {
        await startRun(runId);
        startSSE(runId);
        _setStatus(`Run iniciado: ${runId.slice(0, 8)}...`);
      } catch (e) { _setStatus(`Play error: ${e.message}`); }
    });

    _panel.querySelector('#ot-btn-pause').addEventListener('click', async () => {
      const runId = _panel.querySelector('#ot-run-select').value;
      if (!runId) return;
      try { await pauseRun(runId); _setStatus('Run pausado'); } catch (e) { _setStatus(e.message); }
    });

    _panel.querySelector('#ot-btn-stop').addEventListener('click', async () => {
      const runId = _panel.querySelector('#ot-run-select').value;
      if (!runId) return;
      try { await stopRun(runId); stopSSE(); _setStatus('Run detenido'); } catch (e) { _setStatus(e.message); }
    });

    _panel.querySelector('#ot-btn-refresh-runs').addEventListener('click', async () => {
      if (!_conn.connected) return;
      try {
        const runs = await listRuns();
        _updateRunSelect(runs);
      } catch (e) { _setStatus(e.message); }
    });
  }

  function _switchTemplate(key) {
    _currentTemplate = key;
    const tmpl = PROTOCOL_TEMPLATES[key];
    if (!tmpl) return;

    // Render deck
    const deckEl = _panel.querySelector('#ot-proto-deck');
    deckEl.innerHTML = renderDeckMap(tmpl.deckLayout);

    // Info
    const infoEl = _panel.querySelector('#ot-proto-info');
    infoEl.innerHTML = `
      <div class="ot-info-row"><span>Tipo</span><b>${tmpl.icon} ${tmpl.name}</b></div>
      <div class="ot-info-row"><span>Desc</span><b>${tmpl.desc}</b></div>
    `;

    // Params editor
    const paramsEl = _panel.querySelector('#ot-proto-params-body');
    let html = '';
    for (const [key, val] of Object.entries(tmpl.params)) {
      if (Array.isArray(val)) {
        html += `<div class="ot-param-row">
          <label>${key}</label>
          <textarea class="ot-input ot-param" data-key="${key}" rows="2">${
            val.map(v => typeof v === 'object' ? JSON.stringify(v) : v).join('\n')
          }</textarea>
        </div>`;
      } else {
        html += `<div class="ot-param-row">
          <label>${key}</label>
          <input class="ot-input ot-param" data-key="${key}" value="${val}" type="${typeof val === 'number' ? 'number' : 'text'}"/>
        </div>`;
      }
    }
    paramsEl.innerHTML = html;

    // Estimates
    _updateEstimates(tmpl);
  }

  function _updateEstimates(tmpl) {
    const estEl = _panel.querySelector('#ot-proto-estimates');
    const p = tmpl.params;
    let tips = 0, time = 0, steps = 0;

    if (tmpl === PROTOCOL_TEMPLATES.golden_gate) {
      const rxns = p.reactions || 1;
      const parts = (p.parts || []).length;
      tips = rxns * (parts + 4); // buffer + water + enzyme + ligase + parts + mix
      steps = rxns * 6;
      time = Math.ceil(tips * 8 / 60); // ~8s per transfer
    } else if (tmpl === PROTOCOL_TEMPLATES.pcr) {
      tips = (p.reactions || 96) * 3 + 1; // 3 per well (template + 2 primers) + 1 for MM
      steps = (p.reactions || 96) * 3 + 1;
      time = Math.ceil(tips * 6 / 60);
    } else if (tmpl === PROTOCOL_TEMPLATES.serial_dilution) {
      tips = (p.replicates || 12) + (p.replicates || 12) + (p.replicates || 12);
      steps = (p.dilutions || 8) * (p.replicates || 12);
      time = Math.ceil(tips * 10 / 60);
    } else {
      tips = 50; steps = 20; time = 15; // defaults
    }

    estEl.innerHTML = `
      <div class="ot-info-row"><span>Tips estimados</span><b>${tips}</b></div>
      <div class="ot-info-row"><span>Pasos</span><b>${steps}</b></div>
      <div class="ot-info-row"><span>Tiempo ~</span><b>${time} min</b></div>
    `;
  }

  function _gatherParams() {
    const params = {};
    _panel.querySelectorAll('.ot-param').forEach(el => {
      const key = el.dataset.key;
      if (el.tagName === 'TEXTAREA') {
        const lines = el.value.split('\n').filter(l => l.trim());
        try { params[key] = lines.map(l => JSON.parse(l)); }
        catch { params[key] = lines; }
      } else {
        const val = el.value;
        params[key] = el.type === 'number' ? parseFloat(val) || 0 : val;
      }
    });
    return params;
  }

  function _doGenerate() {
    const tmpl = PROTOCOL_TEMPLATES[_currentTemplate];
    if (!tmpl) return;

    const params = _gatherParams();
    const config = {
      name: _panel.querySelector('#ot-proto-name').value || tmpl.name,
      type: _currentTemplate,
      description: tmpl.desc,
      pipetteLeft: _panel.querySelector('#ot-pip-left').value,
      pipetteRight: _panel.querySelector('#ot-pip-right').value,
      params,
    };

    try {
      const code = generateProtocol(config);

      // Show in Code tab
      _panel.querySelector('#ot-code-editor').value = code;

      // Switch to Code tab
      _panel.querySelectorAll('.ot-tab').forEach(t => t.classList.remove('active'));
      _panel.querySelectorAll('.ot-tab-content').forEach(c => c.classList.remove('active'));
      _panel.querySelector('.ot-tab[data-tab="code"]').classList.add('active');
      _panel.querySelector('#ot-tc-code').classList.add('active');

      _setStatus(`Protocolo "${config.name}" generado (${code.split('\n').length} líneas) ✓`);
    } catch (e) {
      _setStatus(`Error generando protocolo: ${e.message}`);
    }
  }

  async function _doUpload() {
    const code = _panel.querySelector('#ot-code-editor').value;
    if (!code.trim()) {
      _doGenerate(); // Generate first if empty
    }
    const finalCode = _panel.querySelector('#ot-code-editor').value;
    if (!finalCode.trim()) { _setStatus('No hay código para subir'); return; }
    if (!_conn.connected) { _setStatus('No conectado al robot'); return; }

    _setStatus('Subiendo protocolo al OT-2...');
    try {
      const name = _panel.querySelector('#ot-proto-name').value || 'synbio_protocol';
      const filename = name.replace(/[^a-zA-Z0-9_-]/g, '_') + '.py';
      const result = await uploadProtocol(finalCode, filename);
      const protocolId = result.data?.id;
      _setStatus(`Protocolo subido: ${protocolId?.slice(0, 8) || 'OK'} ✓`);

      // Optionally create a run
      if (protocolId) {
        const run = await createRun(protocolId);
        _setStatus(`Run creado: ${run.data?.id?.slice(0, 8) || 'OK'} — listo para ejecutar ✓`);
        // Refresh runs
        const runs = await listRuns();
        _updateRunSelect(runs);
      }
    } catch (e) {
      _setStatus(`Upload error: ${e.message}`);
    }
  }

  function _doDownloadFromTemplate() {
    const code = _panel.querySelector('#ot-code-editor').value;
    if (!code.trim()) _doGenerate();
    const finalCode = _panel.querySelector('#ot-code-editor').value;
    if (!finalCode.trim()) return;
    const name = _panel.querySelector('#ot-proto-name').value || 'synbio_protocol';
    _downloadPyFile(finalCode, name.replace(/[^a-zA-Z0-9_-]/g, '_') + '.py');
  }

  function _downloadPyFile(code, filename) {
    const blob = new Blob([code], { type: 'text/x-python' });
    const link = document.createElement('a');
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus(`Descargado: ${filename} ✓`);
  }

  function _validatePython(code) {
    // Basic Python syntax checks
    const errors = [];
    const lines = code.split('\n');

    // Check for required elements
    if (!code.includes('from opentrons import protocol_api')) {
      errors.push('Falta: from opentrons import protocol_api');
    }
    if (!code.includes('def run(protocol')) {
      errors.push('Falta: def run(protocol: protocol_api.ProtocolContext)');
    }
    if (!code.includes("metadata")) {
      errors.push("Falta: metadata dict con 'apiLevel'");
    }
    if (!code.includes("apiLevel")) {
      errors.push("Falta: 'apiLevel' en metadata");
    }

    // Check for matching parentheses/brackets
    let parens = 0, brackets = 0, braces = 0;
    for (const line of lines) {
      for (const ch of line) {
        if (ch === '(') parens++; else if (ch === ')') parens--;
        if (ch === '[') brackets++; else if (ch === ']') brackets--;
        if (ch === '{') braces++; else if (ch === '}') braces--;
      }
    }
    if (parens !== 0) errors.push(`Paréntesis desbalanceados (${parens > 0 ? 'falta )' : 'sobra )'})`);
    if (brackets !== 0) errors.push(`Corchetes desbalanceados (${brackets > 0 ? 'falta ]' : 'sobra ]'})`);
    if (braces !== 0) errors.push(`Llaves desbalanceadas (${braces > 0 ? 'falta }' : 'sobra }'})`);

    if (errors.length === 0) {
      _setStatus('Validación OK: protocolo Python válido ✓');
    } else {
      _setStatus(`Validación: ${errors.length} problemas encontrados`);
      _log(`Validación: ${errors.join('; ')}`, 'warn');
    }
  }

  function _updateRunSelect(runs) {
    const sel = _panel.querySelector('#ot-run-select');
    sel.innerHTML = '<option value="">— Seleccionar run —</option>';
    for (const run of (runs || [])) {
      const opt = document.createElement('option');
      opt.value = run.id;
      const status = run.status || 'idle';
      const created = run.createdAt ? new Date(run.createdAt).toLocaleTimeString() : '';
      opt.textContent = `${run.id.slice(0, 8)}... [${status}] ${created}`;
      sel.appendChild(opt);
    }
  }

  async function _refreshPanelState() {
    if (!_conn.connected) return;

    try {
      // Health
      const health = _conn.health;
      if (health) {
        _panel.querySelector('#ot-health-info').innerHTML = `
          <div class="ot-info-row"><span>Nombre</span><b>${health.name || 'OT-2'}</b></div>
          <div class="ot-info-row"><span>Serial</span><b>${health.robot_serial || '—'}</b></div>
          <div class="ot-info-row"><span>API version</span><b>${health.api_version || '—'}</b></div>
          <div class="ot-info-row"><span>FW version</span><b>${health.fw_version || '—'}</b></div>
          <div class="ot-info-row"><span>System</span><b>${health.system_version || '—'}</b></div>
          <div class="ot-info-row"><span>Links</span><b>${health.links ? Object.keys(health.links).length + ' endpoints' : '—'}</b></div>
        `;
      }

      // Instruments
      const instr = _conn.instruments;
      if (instr && instr.data) {
        let html = '';
        for (const pip of instr.data) {
          const mount = pip.mount || '?';
          const name = pip.instrumentName || pip.displayName || 'Empty';
          const serial = pip.serialNumber || '—';
          html += `<div class="ot-info-row"><span>${mount}</span><b>${name}</b></div>`;
          html += `<div class="ot-info-row"><span>S/N</span><b class="ot-mono">${serial}</b></div>`;
        }
        _panel.querySelector('#ot-pipette-info').innerHTML = html || '<p class="ot-muted">Sin pipetas</p>';
      }

      // Modules
      const mods = _conn.modules;
      if (mods && mods.data) {
        let html = '';
        for (const mod of mods.data) {
          html += `<div class="ot-info-row"><span>${mod.moduleType || mod.type || '?'}</span><b>${mod.displayName || mod.model || '?'}</b></div>`;
          if (mod.data?.currentTemperature !== undefined) {
            html += `<div class="ot-info-row"><span>Temp</span><b>${mod.data.currentTemperature}°C</b></div>`;
          }
        }
        _panel.querySelector('#ot-module-info').innerHTML = html || '<p class="ot-muted">Sin módulos</p>';
      }

      // Protocols
      const protos = await listProtocols().catch(() => []);
      let protoHtml = '';
      for (const p of protos) {
        protoHtml += `<div class="ot-proto-item">
          <span class="ot-proto-name">${p.metadata?.protocolName || p.id?.slice(0, 8) || '?'}</span>
          <span class="ot-proto-id">${p.id?.slice(0, 12) || ''}</span>
        </div>`;
      }
      _panel.querySelector('#ot-protocol-list').innerHTML = protoHtml || '<p class="ot-muted">Sin protocolos</p>';

      // Deck map (connection tab)
      const deckEl = _panel.querySelector('#ot-deck-container');
      deckEl.innerHTML = renderDeckMap(PROTOCOL_TEMPLATES[_currentTemplate]?.deckLayout || {});

      // Connection indicator
      _panel.querySelector('#ot-conn-indicator').className = 'ot-conn-on';
      _panel.querySelector('#ot-btn-connect').disabled = true;
      _panel.querySelector('#ot-btn-disconnect').disabled = false;

    } catch (e) {
      _log(`Refresh error: ${e.message}`, 'warn');
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS INJECTION
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ Opentrons Engine — 12.1 ═══════ */

.ot-panel {
  display: none; flex-direction: column;
  background: #0d1117; border: 1px solid #30363d; border-radius: 8px;
  margin: var(--tool-surface-gap, 8px); overflow: hidden; min-height: 0; max-height: none; position: relative;
  height: calc(100% - (var(--tool-surface-gap, 8px) * 2));
}

.ot-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 5px 10px; background: #161b22; border-bottom: 1px solid #21262d;
  user-select: none; flex-wrap: wrap; gap: 4px;
}
.ot-title { color: #e6edf3; font-weight: 600; font-size: 13px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.ot-toolbar { display: flex; gap: 3px; align-items: center; flex-wrap: wrap; }

.ot-tab-group { display: flex; gap: 0; }
.ot-tab {
  background: #21262d; color: #8b949e; border: 1px solid #30363d;
  padding: 3px 10px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer; transition: all .15s;
}
.ot-tab:first-child { border-radius: 4px 0 0 4px; }
.ot-tab:last-child { border-radius: 0 4px 4px 0; }
.ot-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.ot-tab:hover:not(.active) { color: #c9d1d9; }

.ot-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.ot-close:hover { color: #f85149; }

.ot-body { flex: 1; min-height: 0; overflow: hidden; }
.ot-tab-content { display: none; height: 100%; min-width: 0; min-height: 0; }
.ot-tab-content.active { display: flex; flex-direction: row; min-width: 0; min-height: 0; }

.ot-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; }

.ot-sidebar { width: 260px; min-width: 200px; border-left: 1px solid #21262d; background: #161b22; overflow-y: auto; }
.ot-section { border-bottom: 1px solid #21262d; }
.ot-section-head {
  padding: 5px 8px; background: #0d1117; color: #e6edf3; font-weight: 600;
  font-size: 10px; font-family: "Segoe UI", sans-serif; text-transform: uppercase; letter-spacing: .5px;
}
.ot-info-body { padding: 4px 8px; }
.ot-info-row { display: flex; justify-content: space-between; padding: 1px 0; font-size: 10px; font-family: "Segoe UI", sans-serif; color: #8b949e; gap: 4px; }
.ot-info-row b { color: #c9d1d9; font-weight: 600; text-align: right; word-break: break-all; }
.ot-muted { color: #484f58; font-size: 10px; padding: 2px 0; font-family: "Segoe UI", sans-serif; }
.ot-mono { font-family: "Courier New", monospace; font-size: 9px; }

/* Form */
.ot-conn-form, .ot-proto-form { padding: 6px 8px; background: #161b22; border-bottom: 1px solid #21262d; }
.ot-form-row { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; margin-bottom: 4px; }
.ot-form-row label { color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.ot-input {
  background: #0d1117; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 6px; font-family: "Courier New", monospace; font-size: 11px; min-width: 60px;
}
.ot-input:focus { border-color: #58a6ff; outline: none; }
.ot-input-sm { width: 70px; }
.ot-select {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 2px 5px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
}

.ot-btn {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 8px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
  transition: background .15s; white-space: nowrap;
}
.ot-btn:hover:not(:disabled) { background: #30363d; border-color: #484f58; color: #e6edf3; }
.ot-btn:disabled { opacity: .4; cursor: default; }
.ot-btn-primary { background: #238636; color: #fff; border-color: #2ea043; }
.ot-btn-primary:hover:not(:disabled) { background: #2ea043; }
.ot-btn-danger { background: #da3633; color: #fff; border-color: #f85149; }
.ot-btn-danger:hover:not(:disabled) { background: #f85149; }
.ot-btn-full { width: 100%; margin-bottom: 3px; text-align: center; }

/* Deck */
.ot-deck-container { padding: 8px; display: flex; justify-content: center; }

/* Params */
.ot-proto-params { padding: 6px 8px; }
.ot-params-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; }
.ot-param-row { display: flex; flex-direction: column; gap: 2px; }
.ot-param-row label { color: #6e7681; font-size: 9px; font-family: "Segoe UI", sans-serif; }

/* Protocol list */
.ot-proto-item { display: flex; justify-content: space-between; padding: 2px 0; font-size: 10px; }
.ot-proto-name { color: #58a6ff; font-family: "Segoe UI", sans-serif; }
.ot-proto-id { color: #484f58; font-family: "Courier New", monospace; font-size: 8px; }

/* Run monitor */
.ot-run-controls { padding: 6px 8px; background: #161b22; border-bottom: 1px solid #21262d; }
.ot-run-progress { padding: 4px 8px; }
.ot-progress-bar { height: 6px; background: #21262d; border-radius: 3px; overflow: hidden; }
.ot-progress-fill { height: 100%; background: #58a6ff; border-radius: 3px; transition: width .3s; }
.ot-progress-text { color: #6e7681; font-size: 9px; font-family: "Segoe UI", sans-serif; }

.ot-cmd-container { flex: 1; overflow-y: auto; padding: 4px 8px; }
.ot-cmd-queue { font-family: "Courier New", monospace; font-size: 10px; }
.ot-cmd-item { display: flex; gap: 6px; padding: 1px 0; align-items: center; }
.ot-cmd-status { font-size: 8px; }
.ot-cmd-desc { color: #c9d1d9; flex: 1; }
.ot-cmd-time { color: #484f58; font-size: 8px; }

/* Log */
.ot-log { max-height: 200px; overflow-y: auto; font-family: "Courier New", monospace; font-size: 9px; color: #6e7681; }

/* Code editor */
.ot-code-main { padding: 0; }
.ot-code-editor {
  width: 100%; flex: 1; background: #0d1117; color: #3fb950; border: none;
  padding: 8px 12px; font-family: "Courier New", monospace; font-size: 11px;
  resize: none; line-height: 1.5; tab-size: 4;
}
.ot-code-editor:focus { outline: none; }

/* Empty & status */
.ot-empty-msg { text-align: center; padding: 30px; color: #484f58; width: 100%; }
.ot-empty-icon { font-size: 36px; margin-bottom: 8px; }
.ot-empty-msg p { font-size: 11px; font-family: "Segoe UI", sans-serif; }

.ot-statusbar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 3px 10px; background: #0d1117; border-top: 1px solid #21262d;
  font-size: 10px; font-family: "Courier New", monospace; color: #6e7681;
}
.ot-conn-on { color: #3fb950; font-size: 10px; }
.ot-conn-off { color: #f85149; font-size: 10px; }
`;

  (function _injectCSS() {
    if (document.getElementById('ot-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'ot-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — UTILITIES & PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[OT2] ${msg}`);

    // Append to run log
    const logEl = _panel?.querySelector('#ot-run-log');
    if (logEl) {
      const color = level === 'success' ? '#3fb950' : level === 'error' ? '#f85149' : level === 'warn' ? '#d29922' : '#6e7681';
      logEl.innerHTML += `<div style="color:${color}">[${new Date().toLocaleTimeString()}] ${msg}</div>`;
      logEl.scrollTop = logEl.scrollHeight;
    }
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#ot-status');
    if (el) el.textContent = text;
  }

  function show()    { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide()    { if (_panel) _panel.style.display = 'none'; }
  function isVisible(){ return _panel && _panel.style.display !== 'none'; }
  function toggle()  { isVisible() ? hide() : show(); }

  // ── Public API ──────────────────────────────────────────────

  return {
    // Panel
    show, hide, isVisible, toggle,

    // Connection
    connect, disconnect,
    getHealth, getInstruments, getModules,
    getDeckConfiguration,

    // Protocols
    listProtocols, uploadProtocol, getProtocol, deleteProtocol,
    generateProtocol,
    PROTOCOL_TEMPLATES,
    PROTOCOL_GENERATORS,

    // Runs
    listRuns, createRun, getRun,
    startRun, pauseRun, stopRun, cancelRun,
    getRunCommands,

    // SSE
    startSSE, stopSSE, onRunEvent,

    // Robot control
    homeRobot, setLights,

    // Rendering
    renderDeckMap,
    renderCommandQueue,

    // Data
    LABWARE, PIPETTES, DECK_SLOTS,

    // State
    get connected() { return _conn.connected; },
    get activeRunId() { return _conn.activeRunId; },
    get health() { return _conn.health; },
  };
})();
