(function initAtlasPointWorkspace(global) {
  'use strict';
  function mount(root, options) {
    if (!root) return;
    const { points, selected, observations = [] } = options;
    root.classList.toggle('atlas-organism-notes', !!options.organism);
    root._atlasOptions = options;
    const signature = JSON.stringify({ points, selected: selected?.partId, observations });
    if (root.dataset.signature === signature) return;
    root.dataset.signature = signature;
    const search = root.querySelector('input[type=search]')?.value || '';
    const draft = root.querySelector('textarea')?.value || '';
    root.replaceChildren();
    const add = (parent, tag, text) => {
      const element = document.createElement(tag);
      if (text != null) element.textContent = text;
      parent.appendChild(element);
      return element;
    };
    const heading = add(root, 'h3', options.organism ? 'Cuaderno de observaciones' : 'Puntos anatomicos y observaciones');
    heading.id = 'atlasPointTitle';
    const searchLabel = add(root, 'label', 'Buscar estructura');
    const input = add(searchLabel, 'input'); input.type = 'search'; input.value = search;
    const body = add(root, 'div'); body.className = 'atlas-points-body';
    const list = add(body, 'div'); list.className = 'atlas-points-list';
    list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Puntos dibujados en el atlas');
    const inspect = add(body, 'div'); inspect.className = 'atlas-point-detail';
    let pageIndex = Number(root.dataset.pageIndex || 0);
    const paintList = () => {
      list.replaceChildren();
      const matched = points.filter(point => `${point.title} ${point.kind} ${point.partId}`.toLowerCase().includes(input.value.toLowerCase()));
      pageIndex = Math.min(pageIndex, Math.max(0, Math.ceil(matched.length / 100) - 1));
      root.dataset.pageIndex = String(pageIndex);
      add(list, 'p', `${matched.length} puntos · pagina ${pageIndex + 1}/${Math.max(1, Math.ceil(matched.length / 100))}`);
      matched.slice(pageIndex * 100, (pageIndex + 1) * 100).forEach(point => {
        const button = add(list, 'button', `${point.title} · ${point.partId}`);
        button.type = 'button'; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(point.partId === selected?.partId));
        button.title = point.work; button.dataset.atlasPoint = point.partId;
        button.onclick = () => root._atlasOptions.onSelect(point);
      });
      if (pageIndex > 0) { const prev = add(list, 'button', 'Pagina anterior'); prev.type = 'button'; prev.onclick = () => { pageIndex -= 1; paintList(); }; }
      if ((pageIndex + 1) * 100 < matched.length) { const next = add(list, 'button', 'Pagina siguiente'); next.type = 'button'; next.onclick = () => { pageIndex += 1; paintList(); }; }
      if (!matched.length) add(list, 'p', 'Sin puntos visibles para este filtro');
    };
    input.oninput = () => { pageIndex = 0; paintList(); }; paintList();
    const point = points.find(item => item.partId === selected?.partId) || selected;
    if (point?.partId) {
      add(inspect, 'h4', point.title || point.kind);
      add(inspect, 'p', point.work || 'Funcion no catalogada');
      add(inspect, 'p', `Identidad: ${point.partId} · Capa: ${point.layer || 'N/D'}`);
      add(inspect, 'p', `Origen: ${point.source || 'anatomia-esquematica'}. ${options.molecular ? 'Coordenadas del archivo; identidad y funcion no verificadas de forma independiente.' : 'Geometria conceptual, no evidencia experimental.'}`);
      const source = options.circuit?.parts?.find(part => part.id === point.sourcePartId);
      if (source) {
        add(inspect, 'h4', `Canvas: ${source.name}`);
        add(inspect, 'pre', JSON.stringify(source.properties || {}, null, 2));
      }
      const actions = add(inspect, 'div'); actions.className = 'atlas-point-actions';
      const action = (label, handler) => { const button = add(actions, 'button', label); button.type = 'button'; button.onclick = handler; return button; };
      if (!options.molecular && !options.organism) {
        action('Aislar capa', () => options.onLayer(point.layer, 'solo'));
        if (!point.partId.startsWith('yeast:')) action('Ocultar capa', () => options.onLayer(point.layer, 'toggle'));
      }
      if (options.resolveProtein?.(source?.name || point.title)) {
        action('Estructura de proteina', () => options.onProtein(source?.name || point.title));
      }
      const noteLabel = add(inspect, 'label', 'Nota de observacion');
      const note = add(noteLabel, 'textarea'); note.rows = 3; note.value = draft; note.maxLength = 4000;
      action('Guardar ficha', () => {
        const observation = { part: point, note: note.value.trim(), sourcePart: source || null };
        note.value = '';
        options.onSave(observation);
      });
    } else add(inspect, 'p', 'Sin estructura seleccionada');
    const records = add(root, 'details');
    add(records, 'summary', `Fichas guardadas (${observations.length})`);
    observations.forEach(record => {
      const row = add(records, 'div'); row.className = 'atlas-observation';
      add(row, 'strong', `${record.part.title} · ${record.createdAt}`);
      add(row, 'p', record.note || record.part.work);
      const download = add(row, 'button', 'Descargar ficha'); download.type = 'button';
      download.onclick = () => {
        const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href = url; link.download = `atlas-observacion-${record.id}.json`; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      const remove = add(row, 'button', 'Eliminar ficha'); remove.type = 'button';
      remove.onclick = () => options.onDelete(record.id);
    });
  }
  global.SynBioAtlasPointWorkspace = { mount };
})(typeof window !== 'undefined' ? window : globalThis);