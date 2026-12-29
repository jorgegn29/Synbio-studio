(function (global) {
  'use strict';
  const C = global.ResultMemoryCore;
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const state = {
    selected: null,
    compare: null,
    until: '',
    followHistoryEnd: true,
    historyWarning: '',
    view: 'graph',
    error: '',
    notice: '',
    sessionNotice: '',
    check: null,
    checkStale: false,
    yaw: 0.6,
    pitch: 0.35,
    zoom: 1,
    dragging: false,
    lastX: 0,
    lastY: 0,
  };
  let renderer = null;
  let scene = null;
  let camera = null;
  let world = null;
  let frame = 0;
  let meshes = [];
  let raycaster = null;
  let pointer = null;
  let graphCenter = { x: 0, y: 0, z: 0 };
  let graphExtent = 8;

  const isOpen = () => $('#toolPanelContainer')?.dataset.workspacePerspective === 'result-memory';

  function storage() {
    return global.localStorage;
  }

  function currentProject() {
    const folder = global._synbioState?.openFolderPath;
    if (folder) {
      const parts = String(folder).split(/[\\/]/).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return global._synbioState?.activeFile?.name || 'sin-proyecto';
  }

  function editorSource() {
    const studio = global._synbioState;
    return studio?.activeFile?.model?.getValue?.() || studio?.editor?.getValue?.() || '';
  }

  function loadStore() {
    return C.load(storage());
  }

  function applyHistoryWindow(store) {
    const resolved = C.resolveHistoryUntil(store.records || [], {
      until: state.until,
      followEnd: state.followHistoryEnd,
    });
    state.until = resolved.until;
    state.followHistoryEnd = resolved.followEnd;
    state.historyWarning = resolved.warning || '';
    return resolved;
  }

  function visibleRecords(store) {
    const until = state.until;
    return (store.records || [])
      .filter((record) => !until || String(record.recordedAt) <= until)
      .slice()
      .sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
  }

  function looksLikeLocalSequence(raw) {
    const core = global.SynBioFoldStudioCore;
    if (!core || typeof core.parseSequenceInput !== 'function') return null;
    const parsed = core.parseSequenceInput(raw);
    if (parsed && parsed.valid && parsed.sequence.length >= 16) return parsed.sequence;
    if (typeof core.looksLikeDna === 'function' && core.looksLikeDna(raw) && typeof core.translateDna === 'function') {
      const translated = core.translateDna(raw);
      const sequence = translated && (translated.protein || translated.sequence);
      if (sequence && String(sequence).length >= 16) return String(sequence);
    }
    return null;
  }

  function collectFoldStudioCurrent() {
    const snap = global.FoldStudioWorkbench?.getMemorySnapshot?.();
    if (!snap) {
      return { available: false, reason: 'Fold Studio no está disponible en esta sesión.' };
    }
    const input = String(snap.input || '').trim();
    const lastJobInput = String(snap.lastJobInput || '').trim();
    const localSequence = looksLikeLocalSequence(input);
    const sameAsLastJob = !!(input && lastJobInput && input === lastJobInput);
    const loadedSequence = String(snap.sequence || '').replace(/\s+/g, '').toUpperCase();
    const structureReady = !!(snap.provider && (snap.pdbText || snap.structureFingerprint));
    if (sameAsLastJob && snap.sequence && snap.provider && snap.inputId) {
      return {
        available: true,
        checkable: true,
        input,
        mode: snap.mode,
        importPlddt: snap.importPlddt === true,
        sequence: snap.sequence,
        pdbText: snap.pdbText || '',
        provider: snap.provider,
        providerLabel: snap.providerLabel,
        experimental: snap.experimental === true,
        modelVersion: snap.modelVersion,
        inputId: snap.inputId,
        lastJobInput,
      };
    }
    if (!lastJobInput && snap.sequence && snap.provider && snap.inputId && structureReady) {
      return {
        available: true,
        checkable: true,
        input,
        mode: snap.mode,
        importPlddt: snap.importPlddt === true,
        sequence: snap.sequence,
        pdbText: snap.pdbText || '',
        provider: snap.provider,
        providerLabel: snap.providerLabel,
        experimental: snap.experimental === true,
        modelVersion: snap.modelVersion,
        inputId: snap.inputId,
        lastJobInput,
      };
    }
    if (localSequence) {
      const sameLoadedSequence = !!(loadedSequence && loadedSequence === localSequence);
      return {
        available: true,
        checkable: false,
        input,
        mode: snap.mode,
        importPlddt: snap.importPlddt === true,
        sequence: localSequence,
        pdbText: sameLoadedSequence ? (snap.pdbText || '') : '',
        provider: sameLoadedSequence ? (snap.provider || '') : '',
        providerLabel: sameLoadedSequence ? (snap.providerLabel || '') : '',
        experimental: sameLoadedSequence ? snap.experimental === true : false,
        modelVersion: sameLoadedSequence ? (snap.modelVersion || '') : '',
        inputId: sameLoadedSequence ? (snap.inputId || '') : '',
        lastJobInput,
        reason: 'La secuencia abierta se puede leer, pero el proveedor o las coordenadas actuales no se pueden reconstruir de forma fiable. No se marca como cambiado solo por faltar lastJobInput.',
      };
    }
    return {
      available: true,
      checkable: false,
      input,
      mode: snap.mode,
      sequence: loadedSequence,
      lastJobInput,
      reason: input
        ? 'La entrada actual de Fold Studio es una accesión, un ID PDB u otro texto que exigiría red o un nuevo trabajo. Esta comprobación no descarga nada ni vuelve a plegar.'
        : 'Fold Studio no tiene ahora una entrada abierta con la que reconstruir la huella.',
    };
  }

  function collectCurrent() {
    const tools = {};
    const simulation = global.SimulationStudio?.getMemorySnapshot?.();
    tools['simulation-studio'] = simulation && simulation.available
      ? simulation
      : { available: false, reason: 'Simulation Studio no expone ahora el modelo y la configuración abiertos.' };
    tools.diagnostics = {
      available: true,
      sourceText: editorSource(),
      fileName: global._synbioState?.activeFile?.name || '',
    };
    const cellforge = global.CellForgeWorkbench?.getMemorySnapshot?.();
    tools.cellforge = cellforge && cellforge.available
      ? cellforge
      : { available: false, reason: 'CellForge no expone ahora el modelo, la configuración y las observaciones.' };
    tools['fold-studio'] = collectFoldStudioCurrent();
    const foundry = global.SystemsFoundryWorkbench?.getMemorySnapshot?.();
    tools['systems-foundry'] = foundry && foundry.available
      ? foundry
      : { available: false, reason: (foundry && foundry.reason) || 'Systems Foundry no tiene ahora un programa válido.' };
    return { project: currentProject(), tools };
  }

  function checkView() {
    if (!state.check) {
      return `<section class="rm-card"><h3>Comprobar con lo abierto ahora</h3><p>Pulsa el botón para comparar cada registro guardado con el estado actual de su herramienta. La comprobación es de solo lectura: no escribe en la memoria, no descarga nada y no vuelve a ejecutar simulaciones.</p></section>`;
    }
    const stale = state.checkStale
      ? '<p class="rm-error" role="alert">El contenido abierto cambió después de esta comprobación. El resultado corresponde al momento anterior.</p>'
      : '';
    return `<section class="rm-card rm-check">
      <h3>Comprobar con lo abierto ahora</h3>
      <p>${esc(state.check.summary)} Comprobado el ${esc(formatDate(state.check.checkedAt))}.</p>
      ${stale}
      ${(state.check.warnings || []).map((warning) => `<p class="rm-error" role="alert">${esc(warning)}</p>`).join('')}
      <ul class="rm-check-list">${(state.check.records || []).map((row) => `<li>
        <p><b>${esc(toolLabel(row.tool))}</b> · ${esc(row.project)} · ${esc(formatDate(row.recordedAt))} · ${esc(row.statusLabel)}</p>
        <p>${esc(row.reason)}</p>
        ${row.changeKind === 'inherited' ? '<p>Cambio heredado de una dependencia declarada.</p>' : ''}
        ${row.changeKind === 'own' ? '<p>Cambio propio de esta herramienta.</p>' : ''}
        ${row.changeKind === 'own-and-inherited' ? '<p>Cambio propio y, además, cambio heredado de una dependencia declarada.</p>' : ''}
        ${row.changes.length ? `<ul>${row.changes.map((line) => `<li>${esc(line.text)}</li>`).join('')}</ul>` : ''}
        ${row.inherited.length ? `<ul>${row.inherited.map((item) => `<li>Cadena: ${esc(item.chain)}. ${esc(item.reason)}</li>`).join('')}</ul>` : ''}
        ${row.warnings.length ? row.warnings.map((warning) => `<p class="rm-error" role="alert">${esc(warning)}</p>`).join('') : ''}
      </li>`).join('')}</ul>
    </section>`;
  }

  function toolLabel(tool) {
    if (tool === 'simulation-studio') return 'Simulation Studio';
    if (tool === 'diagnostics') return 'Diagnósticos';
    if (tool === 'cellforge') return 'CellForge';
    if (tool === 'fold-studio') return 'Fold Studio';
    if (tool === 'systems-foundry') return 'Systems Foundry';
    return tool || 'herramienta';
  }

  function relationLabel(relation) {
    if (relation === 'supports') return 'apoya';
    if (relation === 'contradicts') return 'contradice';
    if (relation === 'contextualizes') return 'contextualiza';
    return relation;
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value || '');
    return date.toLocaleString('es');
  }

  function formatDisplay(value) {
    if (value === null || value === undefined || value === '') return 'ninguno';
    if (typeof value === 'number' && Number.isFinite(value)) {
      if (Number.isInteger(value)) return String(value);
      return String(Math.round(value * 1e4) / 1e4);
    }
    if (typeof value === 'boolean') return value ? 'sí' : 'no';
    if (Array.isArray(value)) return value.map(formatDisplay).join(', ');
    if (typeof value === 'object') return Object.keys(value).map((key) => `${key}: ${formatDisplay(value[key])}`).join(' · ');
    return String(value);
  }

  function flattenRows(value, prefix, rows) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      rows.push([prefix || 'valor', formatDisplay(value)]);
      return rows;
    }
    Object.keys(value).sort().forEach((key) => {
      const path = prefix ? `${prefix}.${key}` : key;
      const item = value[key];
      if (Array.isArray(item)) {
        item.forEach((entry, index) => {
          if (entry && typeof entry === 'object') flattenRows(entry, `${path}[${index}]`, rows);
          else rows.push([`${path}[${index}]`, formatDisplay(entry)]);
        });
      } else if (item && typeof item === 'object') flattenRows(item, path, rows);
      else rows.push([path, formatDisplay(item)]);
    });
    return rows;
  }

  function disposeObject(object) {
    if (!object) return;
    if (object.geometry) object.geometry.dispose?.();
    const material = object.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose?.());
    else material?.dispose?.();
  }

  function disposeGraph() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    meshes = [];
    if (world) world.traverse(disposeObject);
    if (scene) scene.traverse(disposeObject);
    if (renderer) {
      renderer.dispose?.();
      renderer.forceContextLoss?.();
      renderer.domElement?.remove();
    }
    renderer = null;
    scene = null;
    camera = null;
    world = null;
  }

  function layoutNodes(records) {
    const projects = [...new Set(records.map((record) => record.project))];
    const positions = new Map();
    projects.forEach((project, pIndex) => {
      const group = records.filter((record) => record.project === project);
      const angle = (pIndex / Math.max(projects.length, 1)) * Math.PI * 2;
      const cluster = projects.length > 1 ? 8 : 0;
      const cx = Math.cos(angle) * cluster;
      const cz = Math.sin(angle) * cluster;
      const radius = Math.max(2.2, group.length * 0.7);
      group.forEach((record, index) => {
        const theta = group.length === 1 ? 0 : (index / group.length) * Math.PI * 2;
        positions.set(record.id, {
          x: cx + Math.cos(theta) * (group.length === 1 ? 0 : radius),
          y: (index - (group.length - 1) / 2) * 0.55,
          z: cz + Math.sin(theta) * (group.length === 1 ? 0 : radius),
        });
      });
    });
    return positions;
  }

  function frameCamera() {
    if (!camera) return;
    const distance = Math.max(8, graphExtent * 2.4) / state.zoom;
    camera.position.set(graphCenter.x, graphCenter.y + graphExtent * 0.35, graphCenter.z + distance);
    camera.lookAt(graphCenter.x, graphCenter.y, graphCenter.z);
  }

  function fallbackToList(host, message) {
    disposeGraph();
    state.view = 'list';
    state.notice = message;
    render();
  }

  function mountGraph(host, store) {
    disposeGraph();
    const THREE = global.THREE;
    if (!host) return;
    host.replaceChildren();
    const records = visibleRecords(store);
    if (!records.length) return;
    if (!THREE) {
      fallbackToList(host, 'Three.js no está cargado. Usa la lista accesible.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      if (!renderer.getContext()) throw new Error('WebGL no disponible');
    } catch (_) {
      fallbackToList(host, 'WebGL no está disponible. Se muestra la lista accesible.');
      return;
    }
    renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
    world = new THREE.Group();
    scene.add(world);
    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const light = new THREE.DirectionalLight(0xffffff, 0.7);
    light.position.set(4, 8, 6);
    scene.add(light);
    const positions = layoutNodes(records);
    const coords = [...positions.values()];
    const xs = coords.map((item) => item.x);
    const ys = coords.map((item) => item.y);
    const zs = coords.map((item) => item.z);
    graphCenter = {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: (Math.min(...ys) + Math.max(...ys)) / 2,
      z: (Math.min(...zs) + Math.max(...zs)) / 2,
    };
    graphExtent = Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
      Math.max(...zs) - Math.min(...zs),
      4,
    );
    const graph = C.graph(store, { until: state.until });
    meshes = records.map((record) => {
      const color = record.tool === 'diagnostics' ? 0xffbd79 : record.tool === 'cellforge' ? 0x8ab4ff : record.tool === 'fold-studio' ? 0xc4b5fd : record.tool === 'systems-foundry' ? 0xf5b663 : 0x71e3cd;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(record.id === state.selected ? 0.48 : 0.36, 18, 18),
        new THREE.MeshStandardMaterial({ color, emissive: record.id === state.selected ? 0x224444 : 0x000000 }),
      );
      const pos = positions.get(record.id) || { x: 0, y: 0, z: 0 };
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.userData.id = record.id;
      world.add(mesh);
      return mesh;
    });
    graph.edges.forEach((edge) => {
      const from = positions.get(edge.from);
      const to = positions.get(edge.to);
      if (!from || !to) return;
      const geom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(from.x, from.y, from.z),
        new THREE.Vector3(to.x, to.y, to.z),
      ]);
      const color = edge.kind === 'contradicts' ? 0xd78092 : edge.kind === 'supports' ? 0x7de5d1 : 0x8aa0b5;
      world.add(new THREE.Line(geom, new THREE.LineBasicMaterial({ color })));
    });
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    const resize = () => {
      if (!renderer || !host.clientWidth) return;
      const width = host.clientWidth;
      const height = Math.max(host.clientHeight, 360);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const draw = () => {
      if (!renderer) return;
      resize();
      world.rotation.set(state.pitch, state.yaw, 0);
      frameCamera();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(draw);
    };
    canvas.addEventListener('pointerdown', (event) => {
      state.dragging = true;
      state.lastX = event.clientX;
      state.lastY = event.clientY;
    });
    canvas.addEventListener('pointerup', (event) => {
      const dx = event.clientX - state.lastX;
      const dy = event.clientY - state.lastY;
      state.dragging = false;
      if (Math.hypot(dx, dy) > 4) return;
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.intersectObjects(meshes)[0];
      if (hit?.object?.userData?.id) {
        state.selected = hit.object.userData.id;
        render();
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!state.dragging) return;
      state.yaw += (event.clientX - state.lastX) * 0.01;
      state.pitch = Math.max(-1.1, Math.min(1.1, state.pitch + (event.clientY - state.lastY) * 0.01));
      state.lastX = event.clientX;
      state.lastY = event.clientY;
    });
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      state.zoom = Math.max(0.4, Math.min(3, state.zoom * (event.deltaY > 0 ? 0.92 : 1.08)));
    }, { passive: false });
    draw();
  }

  function kv(rows) {
    return `<dl class="rm-kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  function dependencyLine(dep) {
    if (dep.kind === 'diagnostics-record') {
      const label = dep.record ? `${toolLabel(dep.record.tool)} · ${formatDate(dep.record.recordedAt)}` : 'Diagnósticos';
      return `${label} · ${dep.present ? 'presente' : 'referencia ausente'}`;
    }
    if (dep.kind === 'cellforge-reference') {
      if (dep.match === 'unique' && dep.record) {
        return `CellForge · ${dep.record.model} · ${formatDate(dep.record.recordedAt)} · fuente guardada`;
      }
      if (dep.match === 'ambiguous') {
        return 'CellForge · coincidencia ambigua · no se elige un registro';
      }
      return `CellForge · dependencia externa · no está entre los registros guardados${dep.fingerprint ? ` · ${dep.fingerprint}` : ''}`;
    }
    return `${dep.label || dep.kind} · ${dep.present ? 'presente' : 'referencia ausente'}`;
  }

  function detailView(store) {
    const record = (store.records || []).find((item) => item.id === state.selected);
    if (!record) {
      return `<section class="rm-card"><h3>Registro</h3><p>Selecciona un registro en el grafo o en la lista para ver procedencia, diferencias y evidencia.</p></section>`;
    }
    const prov = C.provenance(store, record.id);
    const evidence = C.evidenceFor(store, record.id);
    const others = visibleRecords(store).filter((item) => item.id !== record.id);
    const fallbackCompare = C.defaultCompareRecord ? C.defaultCompareRecord(visibleRecords(store), record) : (others[0] || null);
    const compareId = state.compare && others.some((item) => item.id === state.compare) ? state.compare : (fallbackCompare && fallbackCompare.id);
    const diff = compareId ? C.diffRuns(store, compareId, record.id) : null;
    const integrity = prov.integrity;
    const paramRows = flattenRows(record.parameters, '', []);
    const metricRows = flattenRows(record.metrics, '', []);
    return `<section class="rm-card"><h3>${esc(toolLabel(record.tool))}</h3>
      ${kv([
        ['Proyecto', record.project],
        ['Fecha', formatDate(record.recordedAt)],
        ['Modelo', record.model],
        ['Semilla', record.seed == null ? 'ninguna' : String(record.seed)],
        ['Huella de entrada', record.inputFingerprint],
        ['Huella de salida', record.outputFingerprint],
        ['SHA-256', record.digest],
      ])}
      <p class="rm-muted">El SHA-256 detecta un cambio accidental o una referencia ausente. No es una firma y no identifica al autor.</p>
      ${integrity.ok ? '<p>Integridad: el digest coincide con el contenido.</p>' : `<p class="rm-error" role="alert">${esc(integrity.issues.map((item) => item.message).join(' '))}</p>`}
      <h3>Procedencia</h3>
      ${prov.dependencies.length ? `<ul>${prov.dependencies.map((dep) => `<li>${esc(dependencyLine(dep))}</li>`).join('')}</ul>` : '<p>Este registro no declara dependencias.</p>'}
      ${prov.dependents.length ? `<p>Registros que dependen de este: ${esc(prov.dependents.map((item) => `${toolLabel(item.tool)} · ${formatDate(item.recordedAt)}`).join('; '))}</p>` : ''}
      <h3>Parámetros</h3>
      ${kv(paramRows)}
      <h3>Métricas</h3>
      ${kv(metricRows)}
      ${record.diagnostics.length ? `<h3>Diagnósticos asociados</h3><ul>${record.diagnostics.map((item) => `<li>${esc(item.severity)} ${esc(item.code)} · ${esc(item.message)}</li>`).join('')}</ul>` : ''}
      <h3>Diferencias</h3>
      ${others.length ? `<label>Comparar con <select data-rm="compare">${others.map((item) => `<option value="${esc(item.id)}" ${item.id === compareId ? 'selected' : ''}>${esc(toolLabel(item.tool))} · ${esc(item.model)} · ${esc(formatDate(item.recordedAt))}</option>`).join('')}</select></label>
        ${diff && !diff.sameTool ? '<p class="rm-error" role="alert">Estos registros son de herramientas distintas. La comparación no es del mismo modelo.</p>' : ''}
        ${diff && diff.sameTool && !diff.sameModel ? '<p class="rm-muted">Estos registros son de la misma herramienta, pero no del mismo modelo.</p>' : ''}
        ${diff && diff.lines.length ? `<ul>${diff.lines.map((line) => `<li>${esc(String(line.text).replace(/-?\d+\.\d{5,}/g, (n) => formatDisplay(Number(n))))}</li>`).join('')}</ul>` : '<p>No hay diferencias en los campos guardados.</p>'}` : '<p>Hace falta otro registro para comparar.</p>'}
      <h3>Evidencia</h3>
      ${evidence.declared.length || evidence.deterministic.length ? `<ul>
        ${evidence.declared.map((item) => `<li>Declarada · ${esc(relationLabel(item.relation))} · ${esc(item.from)} → ${esc(item.to)}${item.note ? ` · ${esc(item.note)}` : ''}</li>`).join('')}
        ${evidence.deterministic.map((item) => `<li>Comparación · ${esc(relationLabel(item.relation))} · ${esc(item.text)}</li>`).join('')}
      </ul>` : '<p>No hay evidencia declarada ni una comparación determinista con otro registro del mismo modelo y proyecto.</p>'}
      ${others.length ? `<div class="rm-fields">
        <label>Otro registro<select data-rm="evidence-to">${others.map((item) => `<option value="${esc(item.id)}">${esc(toolLabel(item.tool))} · ${esc(formatDate(item.recordedAt))}</option>`).join('')}</select></label>
        <label>Relación<select data-rm="evidence-relation"><option value="supports">apoya</option><option value="contradicts">contradice</option><option value="contextualizes">contextualiza</option></select></label>
        <label>Nota<input data-rm="evidence-note" maxlength="400" placeholder="Opcional"></label>
      </div><button data-rm="declare">Declarar evidencia</button>` : ''}
      <p><button data-rm="view-history">Ver historia del resultado</button></p>
    </section>`;
  }

  function historyView(store) {
    const record = (store.records || []).find((item) => item.id === state.selected);
    if (!record) {
      return `<section class="rm-card"><h3>Historia del resultado</h3><p>Selecciona un registro en el grafo o en la lista para reconstruir su historia. Esta vista no escribe en la memoria.</p></section>`;
    }
    const history = C.resultHistory(store, record.id);
    const diagnostics = history.provenance.diagnostics;
    const dependents = history.provenance.dependents;
    const external = history.provenance.external;
    const storedSources = history.provenance.storedSources || [];
    const ambiguous = history.provenance.ambiguous || [];
    const summaryLines = Array.isArray(history.summaryLines) ? history.summaryLines : [history.summary];
    const omittedLine = (count, singular, plural) => {
      if (!count) return '';
      return count === 1
        ? `<p class="rm-muted">Se omitió 1 ${esc(singular)}.</p>`
        : `<p class="rm-muted">Se omitieron ${esc(String(count))} ${esc(plural)}.</p>`;
    };
    return `<section class="rm-card rm-history">
      <h3>Historia del resultado</h3>
      ${summaryLines.map((line) => `<p>${esc(line)}</p>`).join('')}
      ${history.warnings.map((warning) => `<p class="rm-error" role="alert">${esc(warning)}</p>`).join('')}
      <h3>Procedencia</h3>
      ${diagnostics.length ? `<ul>${diagnostics.map((dep) => `<li>${esc(dep.label || 'Diagnósticos')} · ${dep.present ? 'presente' : 'referencia ausente'}</li>`).join('')}</ul>` : (record.tool === 'cellforge' ? '<p>Esta ejecución CellForge no declara una fuente guardada.</p>' : record.tool === 'fold-studio' ? '<p>Este trabajo de Fold Studio no declara una fuente guardada.</p>' : record.tool === 'systems-foundry' ? '<p>Esta ejecución de Systems Foundry no declara una fuente guardada.</p>' : '<p>Este registro no depende de un registro de diagnósticos guardado.</p>')}
      ${storedSources.length ? `<ul>${storedSources.map((dep) => `<li>${esc(dep.label || 'CellForge')} · fuente guardada</li>`).join('')}</ul>` : ''}
      ${dependents.shown.length ? `<ul>${dependents.shown.map((item) => `<li>Simulación dependiente · ${esc(item.label)}</li>`).join('')}</ul>` : '<p>Ninguna simulación guardada depende de este registro.</p>'}
      ${omittedLine(dependents.omitted, 'simulación dependiente', 'simulaciones dependientes')}
      ${ambiguous.length ? `<ul>${ambiguous.map((dep) => `<li>${esc(dep.label || 'CellForge')} · coincidencia ambigua · no se elige un registro${dep.fingerprintShort ? ` · ${esc(dep.fingerprintShort)}` : ''}</li>`).join('')}</ul>` : ''}
      ${external.length ? `<ul>${external.map((dep) => `<li>${esc(dep.label || 'CellForge')} · dependencia externa · no está entre los registros guardados${dep.fingerprintShort ? ` · ${esc(dep.fingerprintShort)}` : ''}</li>`).join('')}</ul>` : ''}
      <h3>Ejecuciones del mismo proyecto, herramienta y modelo</h3>
      <p class="rm-muted">${esc(`${history.runs.total} ${history.runs.total === 1 ? 'ejecución guardada' : 'ejecuciones guardadas'}${history.runs.omitted ? (history.runs.omitted === 1 ? ' · se omitió 1' : ` · se omitieron ${history.runs.omitted}`) : ''}`)}</p>
      <ol class="rm-history-runs">${history.runs.shown.map((item) => `<li${item.selected ? ' class="rm-history-selected"' : ''}>${esc(toolLabel(item.tool))} · ${esc(item.project)} · ${esc(item.model)}${item.fileName ? ` · ${esc(item.fileName)}` : ''} · ${esc(formatDate(item.recordedAt))}${item.selected ? ' · seleccionado' : ''}</li>`).join('')}</ol>
      ${history.runs.steps.length ? history.runs.steps.map((step) => {
        const detailLines = (step.diff && step.diff.lines ? step.diff.lines : []).filter((line) => line.field !== 'inputFingerprint' && line.field !== 'outputFingerprint');
        return `<div class="rm-history-step"><p>De ${esc(formatDate(step.fromRecordedAt))} a ${esc(formatDate(step.toRecordedAt))}</p>
        <p>Huella de entrada: ${step.inputChanged ? 'cambió' : 'no cambió'}. Huella de salida: ${step.outputChanged ? 'cambió' : 'no cambió'}.</p>
        ${detailLines.length ? `<ul>${detailLines.map((line) => `<li>${esc(String(line.text).replace(/-?\d+\.\d{5,}/g, (n) => formatDisplay(Number(n))))}</li>`).join('')}</ul>` : '<p>No hay diferencias en parámetros, semilla ni métricas.</p>'}
      </div>`;
      }).join('') : '<p>No hay un par consecutivo que comparar en las ejecuciones mostradas.</p>'}
      <h3>Evidencia declarada por el usuario</h3>
      ${history.evidence.declared.shown.length ? `<ul>${history.evidence.declared.shown.map((item) => `<li>Declarada · ${esc(relationLabel(item.relation))} · ${esc(item.otherLabel)} · ${esc(formatDate(item.declaredAt))}${item.note ? ` · ${esc(item.note)}` : ''}</li>`).join('')}</ul>` : '<p>No hay evidencia declarada por el usuario sobre este resultado.</p>'}
      ${omittedLine(history.evidence.declared.omitted, 'enlace de evidencia declarada', 'enlaces de evidencia declarada')}
      <h3>Comparaciones automáticas</h3>
      <p class="rm-muted">Estas comparaciones son deterministas. No son evidencia declarada ni apoyo científico.</p>
      ${history.evidence.automatic.shown.length ? `<ul>${history.evidence.automatic.shown.map((item) => `<li>Comparación automática · ${esc(item.comparisonLabel)} · ${esc(item.otherLabel)} · ${esc(item.text)}</li>`).join('')}</ul>` : '<p>No hay una comparación automática con otro registro del mismo grupo.</p>'}
      ${omittedLine(history.evidence.automatic.omitted, 'comparación automática', 'comparaciones automáticas')}
      <h3>Integridad</h3>
      ${history.integrity.ok ? '<p>El digest coincide con el contenido y no faltan referencias.</p>' : `<p class="rm-error" role="alert">${esc(history.integrity.issues.map((item) => item.message).join(' '))}</p>`}
    </section>`;
  }

  function render() {
    if (!isOpen()) return;
    const loaded = loadStore();
    const store = loaded.store;
    const historyWindow = applyHistoryWindow(store);
    const records = visibleRecords(store);
    const times = historyWindow.times;
    if (state.check) state.checkStale = C.checkIsStale(state.check, collectCurrent());
    const notices = [];
    if (loaded.unsupportedVersion != null) {
      notices.push('La memoria local usa una versión de esquema no admitida. No se sobrescribe.');
    }
    const recovery = C.corruptRecovery ? C.corruptRecovery(storage()) : { blocked: false };
    const remembered = C.readNotice ? C.readNotice(storage()) : '';
    if (remembered) state.sessionNotice = remembered;
    const seen = new Set();
    for (const part of [state.sessionNotice, state.notice]) {
      const value = String(part || '').trim();
      if (!value || seen.has(value)) continue;
      seen.add(value);
      notices.push(value);
    }
    $('#rmStatus').innerHTML = state.error
      ? `<p class="rm-error" role="alert">${esc(state.error)}</p>`
      : `<p role="status">${esc(notices.join(' '))}</p>`;
    const empty = !(store.records || []).length;
    const recoveryCard = recovery.needed && !recovery.future
      ? `<section class="rm-card"><h3>Memoria corrupta</h3><p>${esc(recovery.message)}</p><div class="rm-actions"><button data-rm="download-corrupt-current">Descargar valor corrupto</button>${recovery.backup != null ? '<button data-rm="download-corrupt-backup">Descargar copia de seguridad</button>' : ''}<button data-rm="reset-memory">Reiniciar memoria</button></div></section>`
      : '';
    $('#rmMain').innerHTML = recoveryCard + (empty
      ? `<section class="rm-card"><h2>Sin registros</h2><p>No hay ejecuciones guardadas. Ejecuta Simulation Studio, CellForge, Fold Studio o Systems Foundry, o registra los diagnósticos del editor. Esta vista no muestra datos de ejemplo.</p></section>`
      : `<div class="rm-actions">
          <button data-rm="view-graph" ${state.view === 'graph' ? 'disabled' : ''}>Grafo 3D</button>
          <button data-rm="view-list" ${state.view === 'list' ? 'disabled' : ''}>Lista accesible</button>
          <button data-rm="view-history" ${state.view === 'history' ? 'disabled' : ''}>Historia del resultado</button>
          <button data-rm="view-check" ${state.view === 'check' ? 'disabled' : ''}>Comprobar con lo abierto ahora</button>
        </div>
        ${state.view === 'history' || state.view === 'check' ? '' : `<label>Historia hasta <input data-rm="until" type="range" min="0" max="${Math.max(times.length - 1, 0)}" value="${Math.max(historyWindow.index, 0)}"></label>
        <p class="rm-muted">${esc(formatDate(state.until) || '')} · ${esc(C.visibleRecordLabel(records.length))}</p>
        ${state.historyWarning ? `<p class="rm-error" role="alert">${esc(state.historyWarning)}</p>` : ''}
        ${state.followHistoryEnd ? '' : '<p class="rm-muted">El deslizador está en un momento anterior. Los registros posteriores no se muestran hasta que lo muevas al final.</p>'}`}
        <div class="rm-layout${state.view === 'history' || state.view === 'check' ? ' rm-layout-history' : ''}">
          <div>
            <div id="rmScene" class="rm-scene" ${state.view === 'list' || state.view === 'history' || state.view === 'check' ? 'hidden' : ''} role="img" aria-label="Grafo tridimensional de procedencia agrupado por proyecto"></div>
            <div class="rm-card">
              <h3>Lista de registros</h3>
              <div class="rm-list" role="listbox" aria-label="Registros de ejecuciones">${records.map((record) => `<button type="button" role="option" data-rm-select="${esc(record.id)}" aria-selected="${record.id === state.selected ? 'true' : 'false'}">${esc(toolLabel(record.tool))} · ${esc(record.project)} · ${esc(formatDate(record.recordedAt))}</button>`).join('')}</div>
            </div>
          </div>
          <div id="rmDetail">${state.view === 'history' ? historyView(store) : state.view === 'check' ? checkView() : detailView(store)}</div>
        </div>`);
    if (!empty && state.view === 'graph') mountGraph($('#rmScene'), store);
    else disposeGraph();
  }

  function recordDiagnosticsFromEditor() {
    const sourceText = editorSource();
    if (!sourceText) throw new Error('Abre un archivo en el editor antes de registrar diagnósticos.');
    if (!global.BioDiagnostics?.runDiagnostics) throw new Error('El motor de diagnósticos no está disponible.');
    const markers = global.BioDiagnostics.runDiagnostics(sourceText) || [];
    const result = C.persistDiagnostics(storage(), {
      project: currentProject(),
      sourceText,
      markers,
      fileName: global._synbioState?.activeFile?.name || '',
      reason: 'user',
    });
    if (!result.saved) throw new Error(result.error || 'No se pudieron guardar los diagnósticos.');
    state.notice = result.duplicate
      ? 'Esos diagnósticos ya estaban registrados para la misma huella de entrada y de salida.'
      : 'Diagnósticos registrados. Las llamadas en vivo del editor no se guardan solas.';
    if (result.notice) state.sessionNotice = result.notice;
    state.selected = result.record?.id || state.selected;
  }

  function downloadText(name, content) {
    const blob = new Blob([String(content || '')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
  }

  function action(event) {
    const button = event.target.closest('[data-rm], [data-rm-select]');
    if (!button) return;
    if (button.dataset.rmSelect) {
      state.selected = button.dataset.rmSelect;
      render();
      return;
    }
    const key = button.dataset.rm;
    if (key === 'close') { hide({ restoreSurface: true }); return; }
    state.error = '';
    try {
      if (key === 'record-diagnostics') recordDiagnosticsFromEditor();
      if (key === 'view-graph') state.view = 'graph';
      if (key === 'view-list') { state.view = 'list'; disposeGraph(); }
      if (key === 'view-history') { state.view = 'history'; disposeGraph(); }
      if (key === 'view-check') {
        state.view = 'check';
        disposeGraph();
        const current = collectCurrent();
        state.check = C.checkAgainstCurrent(loadStore().store, current, { checkedAt: new Date().toISOString() });
        state.checkStale = false;
        state.notice = 'Comprobación de solo lectura con lo abierto ahora. No se escribió en la memoria.';
      }
      if (key === 'run-check') {
        const current = collectCurrent();
        state.check = C.checkAgainstCurrent(loadStore().store, current, { checkedAt: new Date().toISOString() });
        state.checkStale = false;
        state.view = 'check';
        state.notice = 'Comprobación de solo lectura con lo abierto ahora. No se escribió en la memoria.';
      }
      if (key === 'download-corrupt-current' || key === 'download-corrupt-backup') {
        const exported = C.corruptExport(storage());
        const file = key === 'download-corrupt-backup' ? exported.backup : exported.current;
        if (!file) throw new Error('No hay una copia de seguridad para descargar.');
        downloadText(file.name, file.content);
        state.notice = `Se descargó ${file.name}.`;
      }
      if (key === 'reset-memory') {
        const confirmed = global.confirm('¿Reiniciar la memoria local? La copia de seguridad no se borra. Esta acción solo continúa si la confirmas.');
        if (!confirmed) return;
        const reset = C.resetCorruptMemory(storage(), { confirmed: true });
        if (!reset.ok) throw new Error(reset.error || 'No se pudo reiniciar la memoria.');
        state.notice = 'Memoria reiniciada. La copia de seguridad se conservó.';
      }
      if (key === 'declare') {
        const to = $('[data-rm="evidence-to"]')?.value;
        const relation = $('[data-rm="evidence-relation"]')?.value;
        const note = $('[data-rm="evidence-note"]')?.value || '';
        const result = C.persistEvidence(storage(), { from: state.selected, to, relation, note });
        if (!result.saved) throw new Error(result.error || 'No se pudo guardar la evidencia.');
        state.notice = result.duplicate ? 'Esa evidencia ya estaba declarada.' : 'Evidencia declarada.';
        if (result.notice) state.sessionNotice = result.notice;
      }
    } catch (error) {
      state.error = error.message;
    }
    render();
  }

  function onChange(event) {
    const target = event.target;
    if (target.dataset.rm === 'until') {
      const loaded = loadStore();
      const times = C.historyTimes(loaded.store.records || []);
      const index = Number(target.value);
      state.until = times[index] || '';
      state.followHistoryEnd = !times.length || index >= times.length - 1;
      state.historyWarning = '';
      render();
    }
    if (target.dataset.rm === 'compare') {
      state.compare = target.value;
      render();
    }
  }

  function open() {
    if (isOpen()) { render(); return true; }
    const panel = $('#toolPanelContainer');
    if (!panel) return false;
    ['welcomeScreen', 'editorContainer', 'circuitCanvasContainer'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    panel.dataset.workspacePerspective = 'result-memory';
    panel.classList.add('rm-host');
    panel.style.display = 'flex';
    panel.innerHTML = `<div class="rm-shell"><header class="rm-header"><div><small>SYNBIO STUDIO / MEMORIA LOCAL</small><h2>Memoria de resultados</h2></div><div class="rm-actions"><button class="rm-primary" data-rm="record-diagnostics">Registrar diagnósticos del editor</button><button data-rm="run-check">Comprobar con lo abierto ahora</button><button data-rm="close" aria-label="Cerrar memoria de resultados">×</button></div></header><main class="rm-body"><section class="rm-hero"><small>PROCEDENCIA DE CÁLCULOS LOCALES</small><h1>De dónde sale un resultado, qué cambió y qué evidencia hay.</h1><p>Registro local de ejecuciones de Simulation Studio, de CellForge, de trabajos terminados de Fold Studio, de ejecuciones de programa de Systems Foundry que terminan con estado completed y de diagnósticos pedidos o tomados al terminar un cálculo cuando la simulación procede de ese circuito. No sustituye a Mapa Vivo, Results Hub, Lab Run Center ni Lab Notebook. El SHA-256 detecta cambios accidentales; no es una firma. No se guardan trayectorias completas, vectores de flujo, coordenadas PDB ni artefactos completos de Systems Foundry. Si Simulation Studio guarda una referencia CellForge y hay exactamente un registro CellForge del mismo proyecto con esa huella, la procedencia enlaza esa ejecución. Un trabajo de Fold Studio o una ejecución de Systems Foundry no declara una relación con otro resultado guardado, así que no se inventan aristas de procedencia. Los trabajos antiguos ya guardados por Fold Studio y el historial de Systems Foundry hidratado desde IndexedDB no se registran al hidratarlos; no hay una acción para importarlos. La búsqueda de configuraciones, el benchmark, el ensayo de resiliencia y la inyección de fallos no se registran. El botón «Comprobar con lo abierto ahora» compara cada registro con el estado actual de su herramienta, sin escribir en la memoria, sin descargar nada y sin volver a ejecutar cálculos. Si una herramienta no permite reconstruir la entrada actual, el registro queda como no comprobable.</p></section><div id="rmStatus" aria-live="polite"></div><div id="rmMain"></div></main></div>`;
    $('.rm-shell').addEventListener('click', action);
    $('.rm-shell').addEventListener('change', onChange);
    render();
    return true;
  }

  function hide({ restoreSurface = false } = {}) {
    if (!isOpen()) return false;
    disposeGraph();
    C.clearNotice?.(storage());
    state.sessionNotice = '';
    state.notice = '';
    const panel = $('#toolPanelContainer');
    delete panel.dataset.workspacePerspective;
    panel.classList.remove('rm-host');
    panel.style.display = 'none';
    panel.replaceChildren();
    if (restoreSurface) global._synbioAPI?.switchToEditorView?.();
    return true;
  }

  function recordSimulationRun(snapshot, result) {
    try {
      return C.recordFinishedSimulation(storage(), snapshot, result, {
        runDiagnostics: (sourceText) => (global.BioDiagnostics?.runDiagnostics ? global.BioDiagnostics.runDiagnostics(sourceText) : []),
      });
    } catch (error) {
      return { saved: false, error: error && error.message };
    }
  }

  function recordCellForgeRun(snapshot, result) {
    try {
      return C.recordFinishedCellForge(storage(), snapshot, result);
    } catch (error) {
      return { saved: false, error: error && error.message };
    }
  }

  function recordFoldStudioRun(snapshot, result) {
    try {
      return C.recordFinishedFoldStudio(storage(), snapshot, result);
    } catch (error) {
      return { saved: false, error: error && error.message };
    }
  }

  function recordSystemsFoundryRun(snapshot, result) {
    try {
      return C.recordFinishedSystemsFoundry(storage(), snapshot, result);
    } catch (error) {
      return { saved: false, error: error && error.message };
    }
  }

  global.ResultMemory = {
    open,
    hide,
    isOpen,
    recordSimulationRun,
    recordCellForgeRun,
    recordFoldStudioRun,
    recordSystemsFoundryRun,
    currentProject,
  };
})(window);
