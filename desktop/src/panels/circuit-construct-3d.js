(function initCircuitConstruct3D(global) {
  'use strict';

  const GROUPS = [
    { id: 'regulation', label: 'Regulacion', color: '#36b37e', types: ['promoter', 'inducible_promoter', 'enhancer', 'operator', 'repressor_operator', 'riboswitch', 'toehold_switch', 'aptamer'] },
    { id: 'translation', label: 'Traduccion', color: '#439fe0', types: ['rbs', 'strong_rbs', 'kozak_sequence', 'signal_peptide', 'secretion_signal', 'degron'] },
    { id: 'cargo', label: 'Carga funcional', color: '#e7aa38', types: ['cds', 'effector_cds', 'reporter', 'luciferase_reporter', 'enzyme', 'pathway_enzyme', 'sgrna'] },
    { id: 'vector', label: 'Vector', color: '#e96b87', types: ['origin', 'concentric_origin', 'selection_marker', 'shield_marker'] },
    { id: 'isolation', label: 'Aislamiento', color: '#a7bbc7', types: ['terminator', 'double_terminator', 'insulator', 'fence_insulator', 'ribozyme', 'ribozyme_insulator', 'linker', 'flex_linker', 'spacer', 'utr_spacer', 'scar'] },
    { id: 'custom', label: 'Personalizado', color: '#c7a6ed', types: [] },
  ];
  const ROLES = {
    promoter: 'Inicio de transcripcion', enhancer: 'Modulacion de transcripcion', operator: 'Sitio de regulacion',
    riboswitch: 'Regulacion dependiente de ARN', aptamer: 'Reconocimiento molecular por ARN',
    rbs: 'Inicio de traduccion', signal_peptide: 'Senal de localizacion', degron: 'Etiqueta de recambio proteico',
    cds: 'Region codificante', reporter: 'Lectura de expresion', enzyme: 'Carga catalitica', sgrna: 'ARN guia',
    origin: 'Origen de replicacion', selection_marker: 'Marcador de seleccion', terminator: 'Fin de transcripcion',
    insulator: 'Aislamiento regulador', ribozyme: 'Procesamiento de ARN', linker: 'Enlace entre dominios',
    spacer: 'Separacion de elementos', scar: 'Union de ensamblaje',
  };
  const ALIASES = {
    inducible_promoter: 'promoter', repressor_operator: 'operator', toehold_switch: 'riboswitch',
    strong_rbs: 'rbs', kozak_sequence: 'rbs', secretion_signal: 'signal_peptide', effector_cds: 'cds',
    luciferase_reporter: 'reporter', pathway_enzyme: 'enzyme', concentric_origin: 'origin', shield_marker: 'selection_marker',
    double_terminator: 'terminator', fence_insulator: 'insulator', ribozyme_insulator: 'ribozyme', flex_linker: 'linker', utr_spacer: 'spacer',
  };

  function describe(pack = {}) {
    const nodes = (pack.parts || []).map((part, index) => {
      const group = GROUPS.find(item => item.types.includes(part.type)) || GROUPS[5];
      const type = ALIASES[part.type] || part.type;
      return {
        ...part, index, key: `component-${index}`, group: group.id, color: group.color,
        name: String(part.name || part.type || `Parte ${index + 1}`),
        role: ROLES[type] || 'Funcion no catalogada; consultar propiedades',
        properties: JSON.parse(JSON.stringify(part.properties || {})),
        trace: JSON.parse(JSON.stringify(part.trace || {})),
      };
    });
    const byId = new Map();
    nodes.forEach(node => {
      if (node.id != null) byId.set(String(node.id), [...(byId.get(String(node.id)) || []), node]);
    });
    const unresolved = [];
    const edges = (pack.connections || []).flatMap((edge, index) => {
      const from = byId.get(String(edge.from));
      const to = byId.get(String(edge.to));
      if (from?.length !== 1 || to?.length !== 1) {
        unresolved.push({ ...edge, index });
        return [];
      }
      return [{ ...edge, index, source: from[0].index, target: to[0].index }];
    });
    return { nodes, edges, unresolved, groups: GROUPS };
  }

  let active = null;
  function mount(root, pack, options = {}) {
    if (!root) return;
    const signature = JSON.stringify(pack);
    if (active?.root === root && active.signature === signature) return;
    active?.dispose();
    const model = describe(pack);
    if (!model.nodes.length) { root.replaceChildren(); active = null; return; }
    const saved = options.state || {};
    const state = { selected: saved.selected || 0, filter: saved.filter || 'all', search: '', spread: Number(saved.spread) || 0, yaw: Number(saved.yaw) || 0, pitch: Number(saved.pitch) || 0, zoom: Number(saved.zoom) || 1, labels: saved.labels !== false };
    const save = () => options.onChange?.({ ...state, search: '' });
    root.innerHTML = `<header class="cc3-header"><div><h3>Constructo 3D</h3><p>${model.nodes.length} piezas · ${model.edges.length} conexiones · Modelo esquematico, no estructura molecular</p></div><button type="button" data-cc3="export" title="Descargar constructo JSON" aria-label="Descargar constructo JSON">&#8595;</button></header>
      <div class="cc3-toolbar"><label>Grupo <select data-cc3="filter"><option value="all">Todos</option>${GROUPS.map(group => `<option value="${group.id}">${group.label}</option>`).join('')}</select></label><label>Separacion <input data-cc3="spread" type="range" min="0" max="100" value="${state.spread}"></label><label><input data-cc3="labels" type="checkbox" ${state.labels ? 'checked' : ''}> Etiquetas</label><button type="button" data-cc3="reset" title="Restablecer camara" aria-label="Restablecer camara">&#8634;</button><button type="button" data-cc3="zoom-in" title="Acercar" aria-label="Acercar">+</button><button type="button" data-cc3="zoom-out" title="Alejar" aria-label="Alejar">&#8722;</button></div>
      <div class="cc3-body"><div class="cc3-scene" tabindex="0" role="img" aria-label="Constructo tridimensional"><div class="cc3-labels"></div><div class="cc3-error" hidden></div></div><aside class="cc3-inspector"><label>Buscar pieza <input data-cc3="search" type="search"></label><div class="cc3-list" role="listbox" aria-label="Piezas del constructo"></div><div class="cc3-detail" aria-live="polite"></div></aside></div><div class="cc3-status" role="status"></div>`;
    const sceneElement = root.querySelector('.cc3-scene');
    const labels = root.querySelector('.cc3-labels');
    const list = root.querySelector('.cc3-list');
    const detail = root.querySelector('.cc3-detail');
    const status = root.querySelector('.cc3-status');
    root.querySelector('[data-cc3="filter"]').value = state.filter;
    let renderer, scene, camera, world, observer;
    const meshes = [], lines = [], resources = [], badges = [];
    let frame = 0;
    const THREE = global.THREE;
    const visible = node => (state.filter === 'all' || node.group === state.filter) && `${node.name} ${node.type} ${node.role}`.toLowerCase().includes(state.search.toLowerCase());
    const addText = (parent, tag, value) => { const element = document.createElement(tag); element.textContent = value; parent.appendChild(element); return element; };

    function select(index) {
      state.selected = index;
      save();
      refresh();
    }
    function refresh() {
      const selected = model.nodes[state.selected] || model.nodes[0];
      list.replaceChildren();
      model.nodes.filter(visible).forEach(node => {
        const button = addText(list, 'button', `${node.index + 1}. ${node.name}`);
        button.type = 'button'; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(node === selected));
        button.style.setProperty('--part-color', node.color);
        button.title = `${node.type}: ${node.role}`;
        button.onclick = () => select(node.index);
      });
      detail.replaceChildren();
      addText(detail, 'h4', `${selected.index + 1}. ${selected.name}`);
      addText(detail, 'p', `${selected.type} · ${selected.role}`);
      if (selected.desc || selected.description) addText(detail, 'p', selected.desc || selected.description);
      const fields = document.createElement('dl'); detail.appendChild(fields);
      const entries = [['ID Canvas', selected.id ?? 'Sin ID'], ['Categoria', GROUPS.find(group => group.id === selected.group).label], ...Object.entries(selected.properties)];
      if (Object.keys(selected.trace).length) entries.push(['Procedencia', selected.trace]);
      entries.forEach(([key, value]) => {
        addText(fields, 'dt', key);
        addText(fields, 'dd', typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value));
      });
      const relations = model.edges.filter(edge => edge.source === selected.index || edge.target === selected.index);
      addText(detail, 'h4', `Conexiones (${relations.length})`);
      relations.forEach(edge => {
        const other = edge.source === selected.index ? edge.target : edge.source;
        const button = addText(detail, 'button', `${edge.source === selected.index ? '\u2192' : '\u2190'} ${model.nodes[other].name} · ${edge.type || 'conexion'}`);
        button.type = 'button'; button.onclick = () => select(other);
      });
      if (!relations.length) addText(detail, 'p', 'Sin conexiones declaradas');
      addText(detail, 'p', 'Posiciones y tamanos esquematicos. Funcion y localizacion no verificadas experimentalmente.');
      status.textContent = `${model.nodes.filter(visible).length}/${model.nodes.length} piezas visibles${model.unresolved.length ? ` · ${model.unresolved.length} conexiones sin extremos univocos` : ''}`;
      render();
    }

    function position(index) {
      const columns = Math.ceil(Math.sqrt(model.nodes.length * 1.7));
      const rows = Math.ceil(model.nodes.length / columns);
      const row = Math.floor(index / columns);
      const column = row % 2 ? columns - 1 - index % columns : index % columns;
      return new THREE.Vector3((column - (columns - 1) / 2) * 2.1, ((rows - 1) / 2 - row) * 1.9, Math.sin(index * 0.8) * 0.35 + GROUPS.findIndex(group => group.id === model.nodes[index].group) * state.spread / 90);
    }
    function render() {
      if (!renderer || !sceneElement.clientWidth) return;
      const width = sceneElement.clientWidth, height = sceneElement.clientHeight;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const columns = Math.ceil(Math.sqrt(model.nodes.length * 1.7));
      const rows = Math.ceil(model.nodes.length / columns);
      const extent = Math.max(columns * 2.1 / camera.aspect, rows * 1.9) + 4;
      camera.position.set(0, 0, extent * 1.45 / state.zoom);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld(true);
      world.rotation.set(state.pitch, state.yaw, 0);
      meshes.forEach((mesh, index) => {
        mesh.position.copy(position(index)); mesh.visible = visible(model.nodes[index]);
        mesh.material.emissive.set(index === state.selected ? '#6b736c' : '#000000');
        mesh.scale.setScalar(index === state.selected ? 1.16 : 1);
      });
      lines.forEach((line, index) => {
        const edge = model.edges[index];
        line.visible = meshes[edge.source].visible && meshes[edge.target].visible;
        const from = position(edge.source), to = position(edge.target), direction = to.clone().sub(from);
        line.position.copy(from);
        if (direction.length() > 0) { line.setDirection(direction.clone().normalize()); line.setLength(direction.length(), 0.3, 0.16); }
      });
      world.updateMatrixWorld(true);
      const occupied = [];
      [state.selected, ...model.nodes.map(node => node.index).filter(index => index !== state.selected)].forEach(index => {
        const mesh = meshes[index], badge = badges[index];
        if (!mesh || !badge) return;
        const point = mesh.getWorldPosition(new THREE.Vector3()).project(camera);
        const left = (point.x + 1) * width / 2;
        let top = (-point.y + 1) * height / 2 + 20;
        const selected = index === state.selected;
        const text = selected ? `${index + 1}. ${model.nodes[index].name}` : String(index + 1);
        badge.textContent = text; badge.title = `${model.nodes[index].name}: ${model.nodes[index].role}`;
        badge.style.maxWidth = `${Math.max(60, Math.min(210, width - 24))}px`;
        const badgeWidth = selected ? Math.min(text.length * 6.5 + 16, 210, width - 24) : 30;
        const safeLeft = Math.max(badgeWidth / 2 + 4, Math.min(width - badgeWidth / 2 - 4, left));
        let collision = occupied.some(rect => Math.abs(rect.left - safeLeft) < (rect.width + badgeWidth) / 2 && Math.abs(rect.top - top) < 26);
        for (let attempt = 0; collision && attempt < 3; attempt += 1) {
          top -= 28;
          collision = occupied.some(rect => Math.abs(rect.left - safeLeft) < (rect.width + badgeWidth) / 2 && Math.abs(rect.top - top) < 26);
        }
        const show = mesh.visible && state.labels && point.z < 1 && top > 8 && top < height - 30 && (!collision || selected);
        badge.hidden = !show;
        badge.style.left = `${safeLeft}px`; badge.style.top = `${top}px`;
        badge.setAttribute('aria-pressed', String(selected));
        if (show) occupied.push({ left: safeLeft, top, width: badgeWidth });
      });
      renderer.render(scene, camera);
      sceneElement.dataset.rendered = 'true';
      sceneElement.dataset.meshCount = String(meshes.length);
    }

    try {
      if (!THREE) throw new Error('Three.js no disponible');
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      renderer.setClearColor('#151b20');
      sceneElement.prepend(renderer.domElement);
      scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(38, 1, 0.1, 10000);
      world = new THREE.Group(); scene.add(world);
      scene.add(new THREE.HemisphereLight('#e5f6ff', '#535b68', 2.8));
      const light = new THREE.DirectionalLight('#ffffff', 3); light.position.set(4, 7, 10); scene.add(light);
      model.nodes.forEach(node => {
        const geometry = node.group === 'cargo' ? new THREE.IcosahedronGeometry(0.65, 1) : node.group === 'vector' ? new THREE.TorusGeometry(0.48, 0.17, 12, 32) : new THREE.BoxGeometry(1.05, 0.48, 0.48);
        const material = new THREE.MeshStandardMaterial({ color: node.color, roughness: 0.4, metalness: 0.12 });
        resources.push(geometry, material);
        const mesh = new THREE.Mesh(geometry, material); mesh.userData.index = node.index;
        world.add(mesh); meshes.push(mesh);
        const badge = document.createElement('button'); badge.type = 'button'; badge.onclick = () => select(node.index);
        badge.style.setProperty('--part-color', node.color); labels.appendChild(badge); badges.push(badge);
      });
      model.edges.forEach(edge => {
        const line = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 1, /repress|inhibit/i.test(edge.type) ? '#f47788' : '#8cb7c9');
        world.add(line); lines.push(line);
      });
      observer = new ResizeObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(render); });
      observer.observe(sceneElement);
    } catch (error) {
      const notice = root.querySelector('.cc3-error'); notice.hidden = false;
      notice.textContent = `Visor 3D no disponible: ${error.message}. El inventario del constructo sigue disponible.`;
    }
    let drag = null;
    sceneElement.onpointerdown = event => {
      if (event.target.closest('button')) return;
      drag = { x: event.clientX, y: event.clientY, moved: false };
      sceneElement.setPointerCapture(event.pointerId);
    };
    sceneElement.onpointermove = event => {
      if (!drag) return;
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
      state.yaw += dx * 0.007; state.pitch = Math.max(-1.3, Math.min(1.3, state.pitch + dy * 0.007));
      drag.x = event.clientX; drag.y = event.clientY; render();
    };
    sceneElement.onpointerup = event => {
      if (!drag) return;
      if (!drag.moved && renderer) {
        const bounds = sceneElement.getBoundingClientRect();
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top) / bounds.height * 2 + 1), camera);
        const hit = ray.intersectObjects(meshes.filter(mesh => mesh.visible))[0];
        if (hit) select(hit.object.userData.index);
      }
      drag = null; save();
    };
    sceneElement.onpointercancel = () => { drag = null; };
    sceneElement.onkeydown = event => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      state.yaw += event.key === 'ArrowLeft' ? -0.12 : event.key === 'ArrowRight' ? 0.12 : 0;
      state.pitch += event.key === 'ArrowUp' ? -0.12 : event.key === 'ArrowDown' ? 0.12 : 0;
      render(); save();
    };
    root.querySelector('[data-cc3="search"]').oninput = event => { state.search = event.target.value; refresh(); };
    root.querySelector('[data-cc3="filter"]').onchange = event => { state.filter = event.target.value; save(); refresh(); };
    root.querySelector('[data-cc3="spread"]').oninput = event => { state.spread = Number(event.target.value); save(); render(); };
    root.querySelector('[data-cc3="labels"]').onchange = event => { state.labels = event.target.checked; save(); render(); };
    root.querySelector('[data-cc3="reset"]').onclick = () => { state.yaw = 0; state.pitch = 0; state.zoom = 1; save(); render(); };
    root.querySelector('[data-cc3="zoom-in"]').onclick = () => { state.zoom = Math.min(3, state.zoom * 1.2); save(); render(); };
    root.querySelector('[data-cc3="zoom-out"]').onclick = () => { state.zoom = Math.max(0.35, state.zoom / 1.2); save(); render(); };
    root.querySelector('[data-cc3="export"]').onclick = () => {
      const blob = new Blob([JSON.stringify({ schema: 'synbio-construct-3d/v1', representation: 'schematic-not-molecular', circuit: pack, view: state }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = 'constructo-3d.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    active = { root, signature, dispose() {
      cancelAnimationFrame(frame); observer?.disconnect();
      resources.forEach(resource => resource.dispose());
      lines.forEach(line => line.dispose());
      renderer?.dispose(); renderer?.forceContextLoss();
    } };
    refresh();
  }
  const api = { describe, mount, GROUPS, dispose() { active?.dispose(); active = null; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SynBioCircuitConstruct3D = api;
})(typeof window !== 'undefined' ? window : globalThis);