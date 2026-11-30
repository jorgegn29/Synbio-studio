(function initAtlasSpecimenWorkspace(global) {
  'use strict';
  const YEAST_PARTS = [
    { kind: 'cell_wall', title: 'Pared celular', work: 'Red de glucanos, manoproteinas y quitina: soporte y proteccion osmotica.', color: '#70bca8', scale: [2.3, 2.7, 1.7], position: [0, 0, 0], shell: true },
    { kind: 'plasma_membrane', title: 'Membrana plasmatica', work: 'Bicapa con esteroles; regula transporte y gradientes electroquimicos.', color: '#55a9d8', scale: [2.12, 2.52, 1.55], position: [0, 0, 0], shell: true },
    { kind: 'nucleus', title: 'Nucleo', work: 'Compartimento rodeado de envoltura nuclear que contiene los cromosomas.', color: '#db8aad', scale: [0.75, 0.75, 0.65], position: [-0.8, 0.8, 0.3] },
    { kind: 'nucleolus', title: 'Nucleolo', work: 'Biogenesis de subunidades ribosomicas y procesamiento de ARN ribosomico.', color: '#a24e77', scale: [0.25, 0.25, 0.25], position: [-0.7, 0.85, 0.95] },
    { kind: 'vacuole', title: 'Vacuola', work: 'Almacenamiento, homeostasis ionica y degradacion de macromoleculas.', color: '#5ac8d7', scale: [0.9, 1.1, 0.7], position: [0.65, -0.4, 0.2] },
    { kind: 'mitochondrion', title: 'Mitocondria', work: 'Respiracion y funciones metabolicas. La red y abundancia dependen del estado celular.', color: '#e6a451', scale: [0.85, 0.25, 0.3], position: [-0.7, -1.3, 0.55] },
    { kind: 'endoplasmic_reticulum', title: 'Reticulo endoplasmatico', work: 'Sintesis y procesamiento de proteinas de la via secretora y metabolismo lipidico.', color: '#96ba75', scale: [0.8, 0.22, 0.5], position: [-0.9, -0.2, -0.55] },
    { kind: 'golgi', title: 'Aparato de Golgi', work: 'Modificacion y clasificacion de carga de la via secretora; cisternas dispersas en levaduras.', color: '#ebca63', scale: [0.6, 0.18, 0.45], position: [0.85, 1.25, 0.2] },
    { kind: 'ribosome_80s', title: 'Ribosoma citosolico 80S', work: 'Traduccion de ARN mensajero en el citosol eucariota; no es el ribosoma bacteriano 70S.', color: '#dadde2', scale: [0.16, 0.16, 0.16], position: [-1.25, -0.65, 0.85] },
    { kind: 'bud', title: 'Yema', work: 'Ejemplo de gemacion. No representa todas las especies ni todas las fases del ciclo celular.', color: '#81c3a0', scale: [0.8, 0.95, 0.75], position: [1.7, 2.0, 0] },
  ];
  function resolveOrganism(organism = {}) {
    if (global.SynBioOrganismAtlasModel) return global.SynBioOrganismAtlasModel.resolve(organism);
    const name = String(organism.name || organism.host || 'Organismo sin nombre');
    const text = `${name} ${organism.category || ''} ${organism.description || organism.desc || ''}`.toLowerCase();
    if (/extract|cell.free|lisado|acelular/.test(text)) return { kind: 'unsupported', name, source: 'organisms-catalog', evidence: 'no-cellular-anatomy', description: 'Sistema acelular: no se representa como una celula intacta.' };
    if (/saccharomyces|cerevisiae|komagataella|pastoris|pichia|yarrowia|kluyveromyces|levadura|yeast/.test(text) && !/pombe|fission/.test(text)) {
      return { kind: 'yeast', name, source: 'organisms-catalog', representation: 'budding-yeast-generic', description: organism.desc || organism.description || '', evidence: 'schematic-not-species-reconstruction' };
    }
    if (/e\.?\s*coli|ecoli/.test(text)) return { kind: 'bacteria', name, chassisId: 'ecolik12', source: 'organisms-catalog', evidence: 'schematic-gram-negative' };
    if (/putida/.test(text)) return { kind: 'bacteria', name, chassisId: 'putida-kt2440', source: 'organisms-catalog', evidence: 'schematic-gram-negative' };
    return { kind: 'unsupported', name, source: 'organisms-catalog', evidence: 'no-anatomical-model', description: 'No hay una anatomia compatible registrada. Se conserva la identidad sin dibujar una bacteria sustitutiva.' };
  }
  function yeastPoints() {
    return YEAST_PARTS.map((part, index) => ({ ...part, partId: `yeast:${part.kind}`, layer: part.kind, id: 1, index, source: 'anatomia-eucariota-esquematica' }));
  }
  let active;
  function dispose() { active?.dispose(); active = null; global.SynBioOrganismAtlasViewer?.dispose(); }
  function mount(root, specimen, options = {}) {
    if (!root) return [];
    if (specimen?.kind === 'organism') {
      active?.dispose(); active = null;
      return global.SynBioOrganismAtlasViewer.mount(root, specimen, options);
    }
    global.SynBioOrganismAtlasViewer?.dispose();
    if (!specimen || specimen.kind === 'bacteria') { dispose(); root.replaceChildren(); root._points = []; return []; }
    const signature = JSON.stringify(specimen);
    if (active?.root === root && active.signature === signature) {
      active.options = options;
      active.render?.();
      return root._points || [];
    }
    dispose(); root.replaceChildren(); root._points = [];
    const add = (parent, tag, text) => { const element = document.createElement(tag); element.textContent = text || ''; parent.appendChild(element); return element; };
    add(root, 'h3', specimen.name);
    if (specimen.description && specimen.kind !== 'unsupported') add(root, 'p', specimen.description);
    if (specimen.proteinKey) add(root, 'p', `Catalogo: ${specimen.proteinKey} · UniProt: ${specimen.uniprot || 'N/D'} · PDB: ${(specimen.pdb || []).join(', ') || 'N/D'}`);
    add(root, 'p', specimen.kind === 'yeast' ? 'Anatomia eucariota esquematica. Organelos no a escala; no es una reconstruccion especifica de la cepa.' : specimen.kind === 'molecule' ? 'Coordenadas del archivo importado. La funcion de un atomo no se deduce de su posicion.' : specimen.description);
    if (specimen.kind === 'unsupported') return [];
    const toolbar = add(root, 'div'); toolbar.className = 'atlas-specimen-toolbar';
    const modeLabel = add(toolbar, 'label', specimen.kind === 'yeast' ? 'Compartimento ' : 'Representacion ');
    const mode = add(modeLabel, 'select');
    const optionItems = specimen.kind === 'yeast' ? [{ value: 'all', name: 'Todos' }, ...yeastPoints().map(point => ({ value: point.kind, name: point.title }))] : [{ value: 'stick', name: 'Enlaces y atomos' }, { value: 'sphere', name: 'Esferas' }, { value: 'cartoon', name: 'Cinta proteica' }];
    optionItems.forEach(item => { const option = add(mode, 'option', item.name); option.value = item.value; });
    mode.value = options.view?.specimenMode || optionItems[0].value;
    if (!mode.value) mode.value = optionItems[0].value;
    const sceneElement = add(root, 'div'); sceneElement.className = 'atlas-specimen-scene'; sceneElement.tabIndex = 0;
    sceneElement.setAttribute('aria-label', specimen.kind === 'yeast' ? 'Levadura tridimensional' : 'Estructura molecular');
    const status = add(root, 'p'); status.className = 'atlas-specimen-status'; status.setAttribute('role', 'status');
    const record = { root, signature, options, render: null, dispose() {} };
    active = record;
    const storeView = patch => record.options.onView?.(patch);
    if (specimen.kind === 'molecule') {
      if (!specimen.content) {
        status.textContent = specimen.loading ? 'Descargando coordenadas de referencia RCSB PDB...' : `${specimen.error ? `Descarga no disponible: ${specimen.error}. ` : ''}Sin coordenadas locales. Importa PDB, mmCIF, SDF o XYZ; la identidad de catalogo se mantiene sin generar una estructura.`;
        return [];
      }
      let viewer, observer;
      try {
        const Mol = global.SynBioMolLibrary;
        if (!Mol?.createViewer) throw new Error('Visor molecular local no disponible');
        viewer = Mol.createViewer(sceneElement, { backgroundColor: '#172027', antialias: true });
        const molecularModel = viewer.addModel(specimen.content, specimen.format || 'pdb');
        const atoms = molecularModel.selectedAtoms({});
        if (!atoms.length) throw new Error('El archivo no contiene atomos reconocibles');
        root._points = atoms.map((atom, index) => ({
          partId: `atom:${index}`, kind: 'atom', layer: atom.chain || 'structure', index,
          title: `${atom.elem || '?'} ${atom.atom || ''} · ${atom.resn || 'molecula'} ${atom.resi ?? ''} ${atom.chain || ''}`.trim(),
          work: `Elemento ${atom.elem || 'no identificado'}. Residuo ${atom.resn || 'no anotado'} ${atom.resi ?? ''}; cadena ${atom.chain || 'no anotada'}. Funcion especifica no anotada.`,
          source: specimen.fileName || 'archivo-local', coordinates: [atom.x, atom.y, atom.z],
        }));
        let lastSize = '';
        const fit = () => {
          viewer.resize(); viewer.zoomTo();
          viewer.zoom((atoms.length < 10 ? 2.8 : 0.8) * Math.min(1, sceneElement.clientWidth / Math.max(1, sceneElement.clientHeight)));
        };
        const redraw = () => {
          const size = `${sceneElement.clientWidth}:${sceneElement.clientHeight}`;
          if (size !== lastSize) { lastSize = size; fit(); }
          const selected = record.options.selected;
          viewer.setStyle({}, mode.value === 'cartoon' ? { cartoon: { color: 'spectrum' }, stick: { radius: 0.08 } } : mode.value === 'sphere' ? { sphere: { scale: 0.65 } } : { stick: { radius: 0.15 }, sphere: { scale: 0.25 } });
          viewer.removeAllLabels();
          const point = root._points.find(item => item.partId === selected?.partId);
          if (point) {
            viewer.addStyle({ index: point.index }, { sphere: { color: '#ffd45a', scale: 0.5 } });
            const atom = atoms[point.index];
            viewer.addLabel(point.title, { position: atom, fontSize: 12, backgroundColor: '#172027', fontColor: '#ffffff' });
            status.textContent = `${point.title} · x=${atom.x.toFixed(3)} y=${atom.y.toFixed(3)} z=${atom.z.toFixed(3)} A`;
          }
          viewer.resize(); viewer.render();
        };
        record.render = redraw;
        viewer.setClickable({}, true, atom => {
          const point = root._points[atom.index];
          if (point) record.options.onSelect?.(point);
        });
        mode.onchange = () => { storeView({ specimenMode: mode.value }); redraw(); };
        const reset = add(toolbar, 'button', 'Ajustar estructura'); reset.type = 'button'; reset.onclick = () => { fit(); viewer.render(); };
        status.textContent = `${atoms.length} atomos · ${specimen.fileName || 'archivo local'}`;
        observer = new ResizeObserver(redraw); observer.observe(sceneElement);
        record.dispose = () => { observer.disconnect(); viewer.clear(); sceneElement.replaceChildren(); };
        redraw();
      } catch (error) { status.textContent = `Estructura no disponible: ${error.message}`; }
      return root._points;
    }
    const THREE = global.THREE;
    let renderer, observer;
    const resources = [];
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(Math.min(2, global.devicePixelRatio || 1)); renderer.setClearColor('#172027');
      sceneElement.appendChild(renderer.domElement);
      const scene = new THREE.Scene(), world = new THREE.Group(); scene.add(world);
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
      scene.add(new THREE.HemisphereLight('#ffffff', '#485969', 2.5));
      const light = new THREE.DirectionalLight('#ffffff', 2); light.position.set(4, 6, 8); scene.add(light);
      root._points = yeastPoints();
      const meshes = root._points.map(point => {
        const geometry = new THREE.SphereGeometry(1, 36, 24);
        const material = new THREE.MeshStandardMaterial({ color: point.color, roughness: 0.4, transparent: !!point.shell, opacity: point.shell ? 0.12 : 1, depthWrite: !point.shell, side: THREE.DoubleSide });
        const mesh = new THREE.Mesh(geometry, material); mesh.scale.set(...point.scale); mesh.position.set(...point.position); mesh.userData.point = point;
        world.add(mesh); resources.push(geometry, material); return mesh;
      });
      const labels = add(sceneElement, 'div'); labels.className = 'atlas-specimen-labels';
      const leaderCanvas = add(sceneElement, 'canvas'); leaderCanvas.className = 'atlas-specimen-leaders';
      const badges = root._points.map(point => { const badge = add(labels, 'button', point.title); badge.type = 'button'; badge.onclick = () => record.options.onSelect?.(point); return badge; });
      const draw = () => {
        const view = record.options.view || {};
        const width = sceneElement.clientWidth, height = sceneElement.clientHeight;
        if (!width || !height) return;
        const compact = width < 500;
        const labelHeight = compact ? 220 : 0;
        const renderHeight = height - labelHeight;
        renderer.setSize(width, height, false);
        renderer.setViewport(0, 0, width, renderHeight); camera.aspect = width / renderHeight;
        sceneElement.classList.toggle('atlas-specimen-compact', compact);
        leaderCanvas.width = width; leaderCanvas.height = height;
        const leader = leaderCanvas.getContext('2d');
        camera.position.z = Math.max(9, 9 / camera.aspect); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        world.rotation.set((view.pitch || 0) * Math.PI / 180, (view.yaw || 0) * Math.PI / 180, 0);
        meshes.forEach((mesh, index) => {
          mesh.visible = mode.value === 'all' || mesh.userData.point.kind === mode.value;
          mesh.material.emissive.set(record.options.selected?.partId === mesh.userData.point.partId ? '#465970' : '#000000');
          mesh.updateWorldMatrix(true, false);
          const projected = mesh.getWorldPosition(new THREE.Vector3()).project(camera);
          const leftSide = index % 2 === 0;
          badges[index].hidden = !mesh.visible;
          badges[index].style.left = leftSide ? '8px' : 'auto'; badges[index].style.right = leftSide ? 'auto' : '8px';
          badges[index].style.top = `${12 + Math.floor(index / 2) * (compact ? 40 : 32)}px`;
          badges[index].title = mesh.userData.point.work;
          badges[index].setAttribute('aria-pressed', String(record.options.selected?.partId === mesh.userData.point.partId));
          badges[index].dataset.pointX = String((projected.x + 1) * width / 2);
          if (mesh.visible) {
            const pointX = (projected.x + 1) * width / 2, pointY = labelHeight + (-projected.y + 1) * renderHeight / 2;
            const anchorX = leftSide ? 10 + badges[index].offsetWidth : width - 10 - badges[index].offsetWidth;
            const anchorY = 12 + Math.floor(index / 2) * (compact ? 40 : 32) + badges[index].offsetHeight / 2;
            leader.strokeStyle = record.options.selected?.partId === mesh.userData.point.partId ? '#f8df84' : '#80afa088';
            leader.lineWidth = record.options.selected?.partId === mesh.userData.point.partId ? 2 : 1;
            leader.beginPath(); leader.moveTo(anchorX, anchorY); leader.lineTo(pointX, pointY); leader.stroke();
            leader.beginPath(); leader.arc(pointX, pointY, 3, 0, Math.PI * 2); leader.stroke();
          }
        });
        renderer.render(scene, camera);
      };
      record.render = draw;
      mode.onchange = () => { storeView({ specimenMode: mode.value }); draw(); };
      let drag;
      sceneElement.onpointerdown = event => { if (event.target.closest('button')) return; drag = { x: event.clientX, y: event.clientY, moved: false }; sceneElement.setPointerCapture(event.pointerId); };
      sceneElement.onpointermove = event => {
        if (!drag) return;
        const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
        storeView({ yaw: (record.options.view?.yaw || 0) + dx * 0.5, pitch: Math.max(-80, Math.min(80, (record.options.view?.pitch || 0) + dy * 0.5)) });
        drag.x = event.clientX; drag.y = event.clientY; draw();
      };
      sceneElement.onpointerup = event => {
        if (drag && !drag.moved) {
          const bounds = sceneElement.getBoundingClientRect(), ray = new THREE.Raycaster();
          const labelHeight = bounds.width < 500 ? 220 : 0;
          ray.setFromCamera(new THREE.Vector2((event.clientX - bounds.left) / bounds.width * 2 - 1, -(event.clientY - bounds.top - labelHeight) / (bounds.height - labelHeight) * 2 + 1), camera);
          const candidates = meshes.filter(mesh => mesh.visible && (mode.value !== 'all' || !mesh.userData.point.shell));
          const hit = ray.intersectObjects(candidates)[0]; if (hit) record.options.onSelect?.(hit.object.userData.point);
        }
        drag = null;
      };
      sceneElement.onpointercancel = () => { drag = null; };
      sceneElement.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault(); storeView({ yaw: (record.options.view?.yaw || 0) + (event.key === 'ArrowLeft' ? -12 : event.key === 'ArrowRight' ? 12 : 0), pitch: (record.options.view?.pitch || 0) + (event.key === 'ArrowUp' ? -8 : event.key === 'ArrowDown' ? 8 : 0) });
      };
      observer = new ResizeObserver(draw); observer.observe(sceneElement);
      record.dispose = () => { observer.disconnect(); resources.forEach(resource => resource.dispose()); renderer.dispose(); renderer.forceContextLoss(); };
      status.textContent = `${root._points.length} estructuras anotadas · levadura en gemacion`;
      draw();
    } catch (error) { status.textContent = `Modelo no disponible: ${error.message}`; }
    return root._points;
  }
  const api = { resolveOrganism, yeastPoints, mount, dispose };
  global.SynBioAtlasSpecimenWorkspace = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);