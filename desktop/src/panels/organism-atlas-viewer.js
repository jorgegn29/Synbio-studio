(function initOrganismAtlasViewer(global) {
  'use strict';
  let active;
  const Model = global.SynBioOrganismAtlasModel;
  function dispose() { active?.dispose(); active = null; }
  function mount(root, specimen, options = {}) {
    if (active?.root === root && active.name === specimen.name && active.profile === specimen.profile) {
      active.options = options; active.draw(); return active.points;
    }
    dispose(); root.replaceChildren();
    const THREE = global.THREE;
    const points = Model.describe(specimen);
    const add = (parent, tag, text, className) => {
      const element = document.createElement(tag); if (text != null) element.textContent = text;
      if (className) element.className = className; parent.appendChild(element); return element;
    };
    const head = add(root, 'header', null, 'oa-heading');
    add(head, 'span', specimen.family, 'oa-family');
    add(head, 'h3', specimen.name);
    add(head, 'p', 'Anatomia procedural · escala relativa · no reconstruccion molecular', 'oa-evidence');
    const toolbar = add(root, 'div', null, 'oa-toolbar'); toolbar.setAttribute('aria-label', 'Herramientas del organismo');
    const layout = add(root, 'div', null, 'oa-layout');
    const stage = add(layout, 'div', null, 'oa-scene'); stage.tabIndex = 0; stage.setAttribute('aria-label', `Modelo 3D de ${specimen.name}`);
    const inspector = add(layout, 'aside', null, 'oa-inspector');
    const status = add(root, 'p', '', 'oa-status'); status.setAttribute('role', 'status');
    const record = { root, name: specimen.name, profile: specimen.profile, points, options, draw() {}, dispose() {} };
    active = record; root._points = points;
    const view = () => record.options.view || {};
    const patchView = patch => { record.options.view = { ...view(), ...patch }; record.options.onView?.(patch); record.draw(); };
    const editPart = (partId, patch) => {
      const next = Model.editState(view(), points, partId, patch);
      patchView({ organismEdits: next.organismEdits, organismUndo: next.organismUndo, organismRedo: next.organismRedo });
    };
    const select = point => { record.options.selected = point; record.options.onSelect?.(point); record.draw(); };
    const button = (parent, title, symbol, action) => {
      const element = add(parent, 'button', symbol); element.type = 'button'; element.title = title; element.setAttribute('aria-label', title); element.onclick = action; return element;
    };
    const selectControl = (parent, title, items, handler) => {
      const label = add(parent, 'label', title); const input = add(label, 'select');
      input.setAttribute('aria-label', title);
      items.forEach(([value, name]) => { const option = add(input, 'option', name); option.value = value; });
      input.onchange = () => handler(input.value); return input;
    };
    const slider = (parent, title, min, max, step, handler) => {
      const label = add(parent, 'label', title, 'oa-slider'); const input = add(label, 'input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step;
      input.setAttribute('aria-label', title);
      const output = add(label, 'output'); input.oninput = () => { output.value = input.value; }; input.onchange = () => handler(Number(input.value));
      input._output = output; return input;
    };
    const mode = selectControl(toolbar, 'Vista', [['cutaway', 'Corte anatomico'], ['surface', 'Superficie'], ['xray', 'Transparencia'], ['exploded', 'Despiece']], value => patchView({ organismMode: value }));
    const interaction = selectControl(toolbar, 'Accion', [['orbit', 'Orbitar'], ['move', 'Mover seleccion']], value => patchView({ organismInteraction: value }));
    const zoom = slider(toolbar, 'Zoom', 60, 160, 5, value => patchView({ organismZoom: value }));
    const section = slider(toolbar, 'Plano de corte', -3, 3, 0.1, value => patchView({ organismCut: value }));
    const separation = slider(toolbar, 'Despiece', 0, 1.5, 0.05, value => patchView({ organismSeparation: value }));
    const undo = button(toolbar, 'Deshacer edicion', String.fromCodePoint(0x21b6), () => patchView(Model.history(view(), 'undo')));
    const redo = button(toolbar, 'Rehacer edicion', String.fromCodePoint(0x21b7), () => patchView(Model.history(view(), 'redo')));
    button(toolbar, 'Restablecer camara', String.fromCodePoint(0x2302), () => patchView({ yaw: 20, pitch: -8, organismZoom: 100 }));
    const labelsLabel = add(toolbar, 'label', '', 'oa-toggle'); const labelsInput = add(labelsLabel, 'input'); labelsInput.type = 'checkbox'; add(labelsLabel, 'span', 'Marcadores');
    labelsInput.onchange = () => patchView({ organismLabels: labelsInput.checked });
    const download = (blob, filename) => {
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
    };
    const documentState = () => ({ schema: 'synbio.organism-scene.v1', specimen, view: Model.normalizeView(view(), points), evidence: 'visual-edits-not-biological-engineering', structures: points });
    button(toolbar, 'Exportar escena JSON', String.fromCodePoint(0x2913), () => download(new Blob([JSON.stringify(documentState(), null, 2)], { type: 'application/json' }), 'organismo-escena.json'));
    const importer = add(toolbar, 'input'); importer.type = 'file'; importer.accept = '.json'; importer.hidden = true;
    button(toolbar, 'Importar escena JSON', String.fromCodePoint(0x2912), () => importer.click());
    importer.onchange = async () => {
      try {
        const file = importer.files[0]; if (!file) return; if (file.size > 1024 * 1024) throw new Error('Limite: 1 MB');
        const data = JSON.parse(await file.text());
        if (data.schema !== 'synbio.organism-scene.v1' || data.specimen?.name !== specimen.name || !data.view) throw new Error('La escena debe pertenecer al organismo actual');
        patchView({ ...Model.normalizeView(data.view, points), organismUndo: [...(view().organismUndo || []), view().organismEdits || {}].slice(-30), organismRedo: [] });
        status.textContent = 'Ediciones de escena importadas';
      } catch (error) { status.textContent = `Importacion rechazada: ${error.message}`; }
      importer.value = '';
    };
    const searchLabel = add(inspector, 'label', 'Estructuras'); const search = add(searchLabel, 'input'); search.type = 'search'; search.placeholder = 'Nombre o funcion';
    const inventory = add(inspector, 'div', null, 'oa-inventory'); inventory.setAttribute('role', 'listbox'); inventory.setAttribute('aria-label', 'Estructuras del organismo');
    const detail = add(inspector, 'div', null, 'oa-detail');
    const detailTitle = add(detail, 'h4'); const detailWork = add(detail, 'p');
    const controls = add(detail, 'div', null, 'oa-edit-controls');
    const colorLabel = add(controls, 'label', 'Color'); const color = add(colorLabel, 'input'); color.type = 'color';
    color.onchange = () => selectedPoint() && editPart(selectedPoint().partId, { color: color.value });
    const size = slider(controls, 'Tamano relativo', 0.3, 2, 0.05, value => selectedPoint() && editPart(selectedPoint().partId, { size: value }));
    const positionInputs = ['X', 'Y', 'Z'].map((axis, index) => slider(controls, `Posicion ${axis}`, -3, 3, 0.1, value => {
      const point = selectedPoint(); if (!point) return;
      const position = [...(Model.normalizeEdits(view().organismEdits, points)[point.partId]?.position || [0, 0, 0])]; position[index] = value; editPart(point.partId, { position });
    }));
    const visibleLabel = add(controls, 'label', '', 'oa-toggle'); const visible = add(visibleLabel, 'input'); visible.type = 'checkbox'; add(visibleLabel, 'span', 'Visible');
    visible.onchange = () => selectedPoint() && editPart(selectedPoint().partId, { hidden: !visible.checked });
    const isolate = button(controls, 'Aislar seleccion', String.fromCodePoint(0x25ce), () => selectedPoint() && patchView({ specimenMode: selectedPoint().kind }));
    button(controls, 'Mostrar conjunto', String.fromCodePoint(0x229e), () => patchView({ specimenMode: 'all' }));
    button(controls, 'Restablecer estructura seleccionada', String.fromCodePoint(0x21ba), () => selectedPoint() && editPart(selectedPoint().partId, { color: selectedPoint().color, position: [0, 0, 0], size: 1, hidden: false }));
    function selectedPoint() { return points.find(point => point.partId === record.options.selected?.partId); }
    const inventoryButtons = points.map(point => {
      const element = button(inventory, point.title, '', () => select(point)); element.setAttribute('role', 'option'); element.dataset.organismPoint = point.partId;
      const swatch = add(element, 'span', '', 'oa-swatch'); swatch.style.background = point.color; add(element, 'span', point.title); return element;
    });
    search.oninput = () => inventoryButtons.forEach((element, index) => { element.hidden = !`${points[index].title} ${points[index].work}`.toLowerCase().includes(search.value.toLowerCase()); });
    let renderer, observer;
    const geometries = new Set(), materials = new Set();
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, 2));
      renderer.setClearColor('#182327'); renderer.localClippingEnabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
      stage.appendChild(renderer.domElement);
      const scene = new THREE.Scene(), world = new THREE.Group(); scene.add(world);
      const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 150);
      scene.add(new THREE.HemisphereLight('#ebfaff', '#39424a', 2));
      [[5, 7, 9, '#fff0d8', 3], [-6, 1, 3, '#8fd8de', 2], [0, -3, -6, '#ecc2ab', 2]].forEach(([posX, posY, posZ, tint, intensity]) => { const light = new THREE.DirectionalLight(tint, intensity); light.position.set(posX, posY, posZ); scene.add(light); });
      const clipping = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
      const geometry = value => { geometries.add(value); return value; };
      const sphere = geometry(new THREE.SphereGeometry(1, 32, 24));
      const material = (point, detailMesh = false) => {
        const result = new THREE.MeshStandardMaterial({ color: point.color, roughness: detailMesh ? 0.42 : 0.32, metalness: 0.08, side: THREE.DoubleSide, transparent: !!point.shell || !!point.translucent, opacity: point.shell ? 0.78 : point.translucent ? 0.5 : 1 });
        result.userData.shell = !!point.shell; result.userData.baseOpacity = result.opacity; materials.add(result); return result;
      };
      const mesh = (parent, geom, mat, position = [0, 0, 0], scale = [1, 1, 1]) => { const item = new THREE.Mesh(geom, mat); item.position.set(...position); item.scale.set(...scale); parent.add(item); return item; };
      const tube = (parent, coordinates, radius, mat) => {
        const curve = new THREE.CatmullRomCurve3(coordinates.map(position => new THREE.Vector3(...position)));
        return mesh(parent, geometry(new THREE.TubeGeometry(curve, Math.max(24, coordinates.length * 3), radius, 6, false)), mat);
      };
      const seed = index => { const value = Math.sin(index * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
      const groups = points.map((point, partIndex) => {
        const group = new THREE.Group(); group.userData.point = point; group.position.set(...point.position); group.scale.set(...point.scale); world.add(group);
        const mat = material(point); group.userData.material = mat;
        if (['sphere', 'capsule', 'box', 'nucleus', 'septum'].includes(point.shape)) {
          const geom = point.shape === 'box' ? geometry(new THREE.BoxGeometry(2, 2, 2, 6, 6, 6)) : point.shape === 'capsule' ? geometry(new THREE.CapsuleGeometry(0.72, 0.56, 12, 32)) : sphere;
          mesh(group, geom, mat);
          if (point.shape === 'nucleus') {
            const inner = material({ ...point, color: '#e3adcc' }, true);
            for (let filament = 0; filament < 7; filament++) tube(group, Array.from({ length: 28 }, (_, index) => { const angle = index * 0.43 + filament; return [Math.cos(angle) * (0.4 + filament * 0.03), (index / 27 - 0.5) * 1.4, Math.sin(angle * 1.6) * 0.5]; }), 0.025, inner);
            mat.transparent = true; mat.opacity = 0.4; mat.depthWrite = false;
          }
          if (point.shell) {
            const beads = new THREE.InstancedMesh(sphere, mat, 420); const matrix = new THREE.Matrix4(); const quat = new THREE.Quaternion();
            for (let index = 0; index < 420; index++) { const latitude = Math.acos(1 - 2 * (index + 0.5) / 420), longitude = index * 2.39996; const position = new THREE.Vector3(Math.sin(latitude) * Math.cos(longitude), Math.cos(latitude), Math.sin(latitude) * Math.sin(longitude)); if (point.shape === 'box') position.divideScalar(Math.max(Math.abs(position.x), Math.abs(position.y), Math.abs(position.z))); if (point.shape === 'capsule') { position.x *= 0.72; position.z *= 0.72; position.y = position.y * 0.72 + Math.sign(position.y) * 0.28; } matrix.compose(position.multiplyScalar(1.012), quat, new THREE.Vector3(0.017, 0.017, 0.017)); beads.setMatrixAt(index, matrix); }
            group.add(beads);
          }
        } else if (['particles', 'surface', 'vesicles'].includes(point.shape)) {
          const count = point.shape === 'particles' ? 140 : point.shape === 'surface' ? 64 : 16;
          const particles = new THREE.InstancedMesh(sphere, mat, count); const matrix = new THREE.Matrix4();
          for (let index = 0; index < count; index++) {
            const angle = index * 2.39996, vertical = 1 - 2 * (index + 0.5) / count, radius = Math.sqrt(1 - vertical * vertical);
            const extent = point.shape === 'surface' ? 0.98 : Math.cbrt(seed(index + 1 + partIndex)) * 0.95;
            const position = new THREE.Vector3(Math.cos(angle) * radius, vertical, Math.sin(angle) * radius).multiplyScalar(extent);
            if (point.capsuleSurface) { position.x *= 0.72; position.z *= 0.72; position.y = position.y * 0.72 + Math.sign(position.y) * 0.28; }
            const dimension = point.shape === 'vesicles' ? 0.08 + seed(index) * 0.08 : 0.025 + seed(index) * 0.025;
            matrix.compose(position, new THREE.Quaternion(), new THREE.Vector3(dimension, dimension * 0.72, dimension)); particles.setMatrixAt(index, matrix);
          }
          group.add(particles);
        } else if (point.shape === 'filament') {
          for (let strand = 0; strand < 2; strand++) tube(group, Array.from({ length: 130 }, (_, index) => { const fraction = index / 129, angle = fraction * Math.PI * 18; return [Math.cos(angle) * (0.45 + 0.12 * Math.sin(angle * 0.23)) + Math.cos(angle * 5 + strand * Math.PI) * 0.035, (fraction - 0.5) * 1.8, Math.sin(angle) * 0.5 + Math.sin(angle * 5 + strand * Math.PI) * 0.035]; }), 0.027, mat);
        } else if (point.shape === 'reticulum') {
          for (let band = 0; band < 10; band++) tube(group, Array.from({ length: 38 }, (_, index) => { const angle = index / 37 * Math.PI * 1.7; return [Math.cos(angle) * (0.65 + band * 0.025), Math.sin(angle) * (0.65 + band * 0.025), (band - 4.5) * 0.12 + Math.sin(angle * 4) * 0.09]; }), point.kind === 'cytoskeleton' ? 0.018 : 0.047, mat);
        } else if (point.shape === 'flagella') {
          for (const side of [-1, 1]) tube(group, Array.from({ length: 36 }, (_, index) => [side * (0.25 + index * 0.035), index * 0.045, Math.sin(index * 0.22) * 0.25]), 0.035, mat);
        } else if (['golgi', 'lamellae'].includes(point.shape)) {
          for (let layer = 0; layer < 7; layer++) { const plate = mesh(group, sphere, mat, [0, (layer - 3) * 0.23, 0], [1 - Math.abs(layer - 3) * 0.06, 0.065, 0.65]); plate.rotation.z = layer * 0.035; }
        } else if (['mitochondria', 'chloroplasts'].includes(point.shape)) {
          for (let organelle = 0; organelle < 3; organelle++) {
            const unit = new THREE.Group(); unit.position.set(organelle === 0 ? 0 : organelle === 1 ? 2.0 : -0.3, organelle === 0 ? 0 : organelle === 1 ? 2.4 : 5.6, organelle * -0.45); unit.rotation.z = organelle * 0.9; group.add(unit);
            const outer = material({ ...point, translucent: true }); outer.opacity = 0.3; outer.depthWrite = false; mesh(unit, sphere, outer);
            for (let fold = 0; fold < 9; fold++) {
              const offset = (fold - 4) * 0.18;
              if (point.shape === 'chloroplasts') mesh(unit, sphere, mat, [offset, 0, 0], [0.055, 0.63, 0.58]);
              else tube(unit, Array.from({ length: 16 }, (_, index) => { const angle = index / 15 * Math.PI * 1.8; return [offset + Math.sin(angle * 2) * 0.045, Math.cos(angle) * 0.7, Math.sin(angle) * 0.65]; }), 0.035, mat);
            }
          }
        }
        group.traverse(item => { item.userData.point = point; }); return group;
      });
      const labelLayer = add(stage, 'div', '', 'oa-markers');
      const markers = points.map((point, index) => { const element = button(labelLayer, point.title, String(index + 1).padStart(2, '0'), () => select(point)); element.dataset.organismMarker = point.partId; return element; });
      const selectedLabel = add(stage, 'div', '', 'oa-selected-label');
      button(toolbar, 'Exportar imagen PNG', String.fromCodePoint(0x25a3), () => { record.draw(); renderer.domElement.toBlob(blob => blob && download(blob, 'organismo-3d.png')); });
      let lastEditorSignature = '';
      const syncRange = (input, value) => { input.value = value; input._output.value = String(Number(Number(value).toFixed(2))); };
      function draw() {
        const state = view(), edits = Model.normalizeEdits(state.organismEdits, points), selected = selectedPoint();
        const width = stage.clientWidth, height = stage.clientHeight; if (!width || !height) return;
        renderer.setSize(width, height, false); camera.aspect = width / height;
        camera.position.set(0, 0, Math.max(11.8, 10.8 / camera.aspect) * 100 / (state.organismZoom || 100)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        world.rotation.set((state.pitch ?? -8) * Math.PI / 180, (state.yaw ?? 20) * Math.PI / 180, 0);
        const presentation = state.organismMode || 'cutaway'; clipping.constant = state.organismCut || 0;
        world.updateMatrixWorld(true);
        const occupied = [];
        groups.forEach((group, index) => {
          const point = points[index], edit = edits[point.partId] || {};
          const isolated = state.specimenMode && state.specimenMode !== 'all';
          group.visible = !edit.hidden && (!isolated || state.specimenMode === point.kind);
          const expansion = presentation === 'exploded' ? state.organismSeparation ?? 0.65 : 0;
          group.position.set(...point.position.map((coordinate, axis) => coordinate * (1 + expansion) + (edit.position?.[axis] || 0) + (expansion && point.shell && axis === 0 ? (index - 1) * expansion * 2 : 0)));
          group.scale.set(...point.scale.map(value => value * (edit.size || 1)));
          group.traverse(item => {
            if (!item.material) return;
            item.material.color.set(edit.color || point.color);
            item.material.emissive.set(selected?.partId === point.partId ? '#354344' : '#000000');
            if (point.shell) {
              item.material.clippingPlanes = presentation === 'cutaway' && !isolated ? [clipping] : [];
              item.material.opacity = presentation === 'xray' ? 0.09 : presentation === 'surface' ? 0.95 : 0.65;
              item.material.depthWrite = presentation !== 'xray';
            }
          });
          group.updateWorldMatrix(true, true);
          const anchor = group.getWorldPosition(new THREE.Vector3());
          if (point.shell) anchor.add(new THREE.Vector3((index % 2 ? 1 : -1) * point.scale[0] * 0.85, 0.5 - index * 0.28, 0));
          anchor.project(camera);
          const marker = markers[index]; marker.hidden = !group.visible || state.organismLabels === false || anchor.z > 1;
          let markerX = Math.max(18, Math.min(width - 18, (anchor.x + 1) * width / 2));
          let markerY = Math.max(18, Math.min(height - 48, (1 - anchor.y) * height / 2));
          for (let attempt = 0; attempt < 60 && occupied.some(position => Math.abs(position[0] - markerX) < 30 && Math.abs(position[1] - markerY) < 30); attempt++) {
            markerX = Math.max(18, Math.min(width - 18, (anchor.x + 1) * width / 2 + Math.cos(attempt * 2.4) * (32 + attempt * 3)));
            markerY = Math.max(18, Math.min(height - 48, (1 - anchor.y) * height / 2 + Math.sin(attempt * 2.4) * (32 + attempt * 3)));
          }
          if (!marker.hidden) occupied.push([markerX, markerY]);
          marker.style.left = `${markerX}px`;
          marker.style.top = `${markerY}px`;
          marker.setAttribute('aria-pressed', String(selected?.partId === point.partId));
          inventoryButtons[index].setAttribute('aria-selected', String(selected?.partId === point.partId));
          inventoryButtons[index].classList.toggle('oa-is-hidden', !!edit.hidden);
          inventoryButtons[index].querySelector('.oa-swatch').style.background = edit.color || point.color;
        });
        renderer.render(scene, camera);
        mode.value = presentation; interaction.value = state.organismInteraction || 'orbit'; labelsInput.checked = state.organismLabels !== false;
        section.disabled = presentation !== 'cutaway'; separation.disabled = presentation !== 'exploded';
        syncRange(zoom, state.organismZoom || 100); syncRange(section, state.organismCut || 0); syncRange(separation, state.organismSeparation ?? 0.65);
        undo.disabled = !(state.organismUndo || []).length; redo.disabled = !(state.organismRedo || []).length;
        selectedLabel.textContent = selected ? `${String(selected.index + 1).padStart(2, '0')} · ${selected.title}` : specimen.family;
        const editorSignature = JSON.stringify([selected?.partId, selected ? edits[selected.partId] : null]);
        if (editorSignature !== lastEditorSignature) {
          lastEditorSignature = editorSignature; detailTitle.textContent = selected?.title || 'Sin seleccion'; detailWork.textContent = selected?.work || '';
          controls.hidden = !selected; isolate.disabled = !selected;
          if (selected) { const edit = edits[selected.partId] || {}; color.value = edit.color || selected.color; syncRange(size, edit.size || 1); positionInputs.forEach((input, axis) => syncRange(input, edit.position?.[axis] || 0)); visible.checked = !edit.hidden; }
        }
        status.textContent = `${specimen.family} · ${groups.filter(group => group.visible).length}/${points.length} estructuras · ${Object.keys(edits).length} editadas`;
      }
      record.draw = draw;
      const hitTest = event => {
        const rect = stage.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
        const hits = ray.intersectObjects(groups.filter(group => group.visible), true);
        return hits.find(hit => !hit.object.userData.point.shell || ((view().organismMode || 'cutaway') !== 'cutaway' || clipping.distanceToPoint(hit.point) >= 0))?.object.userData.point;
      };
      let drag;
      stage.onpointerdown = event => {
        if (event.target.closest('button') || event.button !== 0) return;
        const point = hitTest(event); if (view().organismInteraction === 'move' && point) select(point);
        drag = { x: event.clientX, y: event.clientY, yaw: view().yaw || 0, pitch: view().pitch || 0, point: selectedPoint(), edits: view().organismEdits || {}, moved: false };
        stage.setPointerCapture(event.pointerId);
      };
      stage.onpointermove = event => {
        if (!drag) return; const deltaX = event.clientX - drag.x, deltaY = event.clientY - drag.y;
        if (Math.abs(deltaX) + Math.abs(deltaY) > 3) drag.moved = true;
        if (view().organismInteraction === 'move' && drag.point) {
          const original = drag.edits[drag.point.partId] || {}, position = [...(original.position || [0, 0, 0])];
          const distance = camera.position.z * Math.tan(19 * Math.PI / 180) * 2 / stage.clientHeight;
          const offset = new THREE.Vector3(deltaX * distance, -deltaY * distance, 0).applyQuaternion(world.quaternion.clone().invert());
          offset.toArray().forEach((value, axis) => { position[axis] = Math.max(-3, Math.min(3, position[axis] + value)); });
          record.options.view = { ...view(), organismEdits: Model.normalizeEdits({ ...drag.edits, [drag.point.partId]: { ...original, position } }, points) }; draw();
        } else { record.options.view = { ...view(), yaw: drag.yaw + deltaX * 0.4, pitch: Math.max(-85, Math.min(85, drag.pitch + deltaY * 0.4)) }; draw(); }
      };
      stage.onpointerup = event => {
        if (!drag) return;
        if (!drag.moved) { const point = hitTest(event); if (point) select(point); }
        else if (view().organismInteraction === 'move' && drag.point) patchView({ organismEdits: view().organismEdits, organismUndo: [...(view().organismUndo || []), drag.edits].slice(-30), organismRedo: [] });
        else patchView({ yaw: view().yaw, pitch: view().pitch });
        drag = null;
      };
      stage.onpointercancel = () => { if (drag) record.options.view = { ...view(), organismEdits: drag.edits, yaw: drag.yaw, pitch: drag.pitch }; drag = null; draw(); };
      stage.onwheel = event => { event.preventDefault(); patchView({ organismZoom: Math.max(60, Math.min(160, (view().organismZoom || 100) - Math.sign(event.deltaY) * 5)) }); };
      stage.onkeydown = event => {
        if (event.target !== stage) return;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) { event.preventDefault(); patchView({ yaw: (view().yaw || 0) + (event.key === 'ArrowLeft' ? -10 : event.key === 'ArrowRight' ? 10 : 0), pitch: Math.max(-85, Math.min(85, (view().pitch || 0) + (event.key === 'ArrowUp' ? -10 : event.key === 'ArrowDown' ? 10 : 0))) }); }
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); patchView(Model.history(view(), event.shiftKey ? 'redo' : 'undo')); }
      };
      observer = new ResizeObserver(draw); observer.observe(stage);
      record.dispose = () => { observer.disconnect(); geometries.forEach(item => item.dispose()); materials.forEach(item => item.dispose()); renderer.dispose(); renderer.forceContextLoss(); };
      draw();
    } catch (error) { observer?.disconnect(); renderer?.dispose(); status.textContent = `Modelo 3D no disponible: ${error.message}`; }
    return points;
  }
  global.SynBioOrganismAtlasViewer = { mount, dispose };
})(typeof window !== 'undefined' ? window : globalThis);