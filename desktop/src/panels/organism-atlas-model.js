(function initOrganismAtlasModel(global) {
  'use strict';
  const clone = value => JSON.parse(JSON.stringify(value));
  const part = (kind, title, work, shape, color, position, scale, extra = {}) => ({ kind, title, work, shape, color, position, scale, ...extra });
  const profiles = [
    ['cellfree', /pure system|extract|reticulocyte|cell.free|lisado|acelular|wheat germ/i, 'Sistema acelular'],
    ['fission', /pombe/i, 'Levadura por fision'],
    ['yeast', /cerevisiae|pastoris|komagataella|lipolytica|marxianus|saccharomyces|levadura|yeast/i, 'Levadura por gemacion'],
    ['cyanobacteria', /synechocystis|cyanobacter/i, 'Cianobacteria'],
    ['wallless', /mycoplasma/i, 'Bacteria sin pared'],
    ['grampositive', /subtilis|glutamicum/i, 'Bacteria con pared gruesa'],
    ['gramnegative', /coli|putida|natriegens/i, 'Bacteria gramnegativa'],
    ['algae', /chlamydomonas/i, 'Alga unicelular'],
    ['plant', /arabidopsis|nicotiana|physcomitrella|physcomitrium|vegetal|plant/i, 'Celula vegetal'],
    ['insect', /sf9|spodoptera|drosophila|insect/i, 'Celula de insecto'],
    ['animal', /hek293|cho.k1|hela|jurkat|ipsc|mamif|mammal|human/i, 'Celula de mamifero'],
  ];
  function resolve(organism = {}) {
    const name = String(organism.name || organism.host || 'Organismo');
    const match = profiles.find(entry => entry[1].test(`${name} ${organism.category || ''} ${organism.desc || organism.description || ''}`));
    return { kind: 'organism', name, profile: match?.[0] || 'generic', family: match?.[2] || 'Celula generica no clasificada', source: 'organisms-catalog', evidence: 'procedural-anatomy-not-molecular-reconstruction', description: organism.desc || organism.description || '' };
  }
  function describe(specimen) {
    const profile = specimen.profile || resolve(specimen).profile;
    const bacterial = ['gramnegative', 'grampositive', 'wallless', 'cyanobacteria'].includes(profile);
    const plant = ['plant', 'algae'].includes(profile);
    const yeast = ['yeast', 'fission'].includes(profile);
    const rod = ['gramnegative', 'grampositive', 'fission'].includes(profile);
    const envelope = rod ? [1.45, 2.9, 1.45] : plant ? [2.4, 2.8, 1.65] : [2.35, 2.65, 1.8];
    const shape = rod ? 'capsule' : profile === 'plant' ? 'box' : 'sphere';
    const parts = [];
    const add = (...args) => parts.push(part(...args));
    if (profile === 'cellfree') {
      add('reaction', 'Volumen de reaccion', 'Representacion de una mezcla acelular; no tiene membrana ni organelos intactos.', 'sphere', '#608ba5', [0, 0, 0], [2.7, 2.7, 2.7], { shell: true });
      add('ribosomes', /pure|coli/i.test(specimen.name) ? 'Ribosomas 70S' : 'Ribosomas 80S', 'Traduccion de ARN en el sistema acelular. Abundancia ilustrativa, no una receta.', 'particles', '#e4c57a', [0, 0, 0], [2.2, 2.2, 2.2]);
      add('rna', 'ARN molde', 'Plantillas de ARN de la mezcla. Trazado conceptual sin secuencia definida.', 'filament', '#d889b2', [0, 0, 0], [1.8, 1.8, 1.3]);
      add('soluble', 'Componentes solubles', 'Factores y macromoleculas representados de manera generica; composicion no especificada.', 'particles', '#63cbb7', [0, 0, 0], [2.1, 2.1, 2.1]);
    } else {
      if (['grampositive', 'gramnegative', 'cyanobacteria', 'plant', 'algae', 'yeast', 'fission'].includes(profile)) {
        add('wall', 'Pared celular', bacterial ? 'Peptidoglucano estructural; espesor esquematico. Corynebacterium posee una envoltura mas compleja que esta plantilla.' : yeast ? 'Glucanos, manoproteinas y quitina: soporte mecanico y osmotico.' : profile === 'algae' ? 'Envoltura extracelular de composicion dependiente de la especie; no se equipara a una pared vegetal de celulosa.' : 'Pared rica en polisacaridos: soporte y organizacion tisular.', shape, '#64bda1', [0, 0, 0], envelope.map(value => value * 1.05), { shell: true });
      }
      if (['gramnegative', 'cyanobacteria'].includes(profile)) add('outer_membrane', 'Membrana externa', 'Barrera externa de la envoltura bacteriana; no representa permeabilidad medida.', shape, '#86a8d8', [0, 0, 0], envelope.map(value => value * 1.1), { shell: true });
      add('membrane', 'Membrana plasmatica', 'Bicapa lipidica que delimita el citoplasma y regula transporte y gradientes.', shape, '#56aeca', [0, 0, 0], envelope, { shell: true });
      add('ribosomes', bacterial ? 'Ribosomas 70S' : 'Ribosomas citosolicos 80S', 'Complejos de traduccion de ARN mensajero. Numero y distribucion ilustrativos.', 'particles', '#edce8a', [0, 0, 0], envelope.map((value, axis) => value * (rod && axis !== 1 ? 0.62 : 0.82)));
      if (bacterial) {
        add('nucleoid', 'Nucleoide', 'ADN cromosomico organizado sin envoltura nuclear. Trayectoria sin secuencia ni empaquetamiento medidos.', 'filament', '#cf8ec8', [0, 0, 0], [0.9, 1.8, 0.9]);
        add('transport', 'Proteinas de membrana', 'Representacion generica de complejos de transporte; identidad molecular no asignada.', 'surface', '#f0bd79', [0, 0, 0], envelope, { capsuleSurface: rod });
        if (profile === 'cyanobacteria') add('thylakoids', 'Tilacoides', 'Membranas fotosinteticas intracelulares; distribucion esquematica.', 'lamellae', '#7fc67b', [0, 0, 0], [1.7, 1.9, 1.15]);
      } else {
        add('nucleus', 'Nucleo', 'Compartimento de los cromosomas y de procesos de expresion genetica.', 'nucleus', '#bb83b6', [-0.8, 0.75, 0.3], [0.82, 0.88, 0.78]);
        add('nucleolus', 'Nucleolo', 'Procesamiento de ARN ribosomico y biogenesis de subunidades ribosomicas.', 'sphere', '#e4a2c5', [-0.82, 0.8, 0.68], [0.24, 0.27, 0.23]);
        add('mitochondria', 'Mitocondrias', 'Respiracion y metabolismo; crestas internas esquematicas. No indica actividad medida.', 'mitochondria', '#ee9b6a', [-0.7, -1.35, 0.4], [0.85, 0.34, 0.4]);
        add('er', 'Reticulo endoplasmatico', 'Red membranosa de sintesis y procesamiento de proteinas y lipidos.', 'reticulum', '#81bebb', [-0.8, 0.5, -0.25], [1.4, 1.3, 0.85]);
        add('golgi', 'Aparato de Golgi', 'Cisternas implicadas en modificacion y clasificacion de carga secretora.', 'golgi', '#ecc578', [0.8, 1.1, 0.25], [0.72, 0.5, 0.6]);
        add('vesicles', 'Vesiculas', 'Compartimentos de transporte intracelular; identidades especificas no asignadas.', 'vesicles', '#8ccbc3', [0.65, -0.2, 0.55], [1, 1.2, 0.65]);
        if (plant || yeast) add('vacuole', 'Vacuola', 'Compartimento de homeostasis, almacenamiento y degradacion.', 'sphere', '#6bbcc9', [0.65, -0.4, 0.2], plant ? [1.2, 1.65, 0.85] : [0.85, 1.05, 0.7], { translucent: true });
        if (plant) add('chloroplasts', 'Cloroplastos', 'Plastidios fotosinteticos con membranas internas. Plantilla de celula fotosintetica, no de todos los tejidos.', 'chloroplasts', '#83c680', [1.3, -1.2, 0.55], [0.65, 0.35, 0.4]);
        if (profile === 'yeast') add('bud', 'Yema', 'Ejemplo de gemacion; no todas las celulas ni fases presentan una yema.', 'sphere', '#7cc6ab', [1.55, 2, 0], [0.75, 0.87, 0.65], { translucent: true });
        if (profile === 'fission') add('septum', 'Plano de division', 'Ejemplo de septo durante fision; estado ilustrativo del ciclo celular.', 'septum', '#b7d89b', [0, 0, 0], [1.02, 0.08, 1.02]);
        if (profile === 'algae') add('flagella', 'Flagelos', 'Apendices locomotores eucariotas; geometria ilustrativa del axonema.', 'flagella', '#abd3a0', [0, 2.2, 0], [1, 1.4, 1]);
        if (['animal', 'insect', 'generic'].includes(profile)) add('cytoskeleton', 'Citoesqueleto', 'Red de filamentos para organizacion, transporte y mecanica celular.', 'reticulum', '#88a7d8', [0, 0, 0], [2.05, 2.3, 1.45]);
      }
    }
    return parts.map((entry, index) => {
      const compactOrganelle = profile === 'fission' && !entry.shell && !['ribosomes', 'septum'].includes(entry.kind);
      return { ...entry, position: compactOrganelle ? entry.position.map((value, axis) => value * (axis === 0 ? 0.52 : 1)) : entry.position, scale: compactOrganelle ? entry.scale.map((value, axis) => value * (axis === 0 ? 0.58 : axis === 2 ? 0.7 : 1)) : entry.scale, partId: `organism:${entry.kind}`, layer: entry.kind, index, id: 1, source: `${specimen.name}:anatomia-procedural`, evidence: 'schematic' };
    });
  }
  function normalizeEdits(edits = {}, points = []) {
    const result = {};
    for (const point of points) {
      const edit = edits[point.partId]; if (!edit || typeof edit !== 'object') continue;
      const finite = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback;
      result[point.partId] = {
        hidden: edit.hidden === true, color: /^#[a-f0-9]{6}$/i.test(edit.color) ? edit.color : point.color,
        size: finite(edit.size, 1, 0.3, 2),
        position: [0, 1, 2].map(axis => finite(edit.position?.[axis], 0, -3, 3)),
      };
    }
    return result;
  }
  function editState(view, points, partId, patch) {
    const current = normalizeEdits(view.organismEdits, points);
    if (!points.some(point => point.partId === partId)) return clone(view);
    const next = normalizeEdits({ ...current, [partId]: { ...current[partId], ...patch } }, points);
    if (JSON.stringify(current) === JSON.stringify(next)) return clone(view);
    return { ...view, organismEdits: next, organismUndo: [...(view.organismUndo || []), current].slice(-30), organismRedo: [] };
  }
  function normalizeView(input = {}, points = []) {
    const finite = (key, fallback, min, max) => typeof input[key] === 'number' && Number.isFinite(input[key]) ? Math.max(min, Math.min(max, input[key])) : fallback;
    return {
      organismEdits: normalizeEdits(input.organismEdits, points),
      organismMode: ['cutaway', 'surface', 'xray', 'exploded'].includes(input.organismMode) ? input.organismMode : 'cutaway',
      organismCut: finite('organismCut', 0, -3, 3), organismSeparation: finite('organismSeparation', 0.65, 0, 1.5),
      organismZoom: finite('organismZoom', 100, 60, 160), organismLabels: input.organismLabels !== false,
      specimenMode: points.some(point => point.kind === input.specimenMode) ? input.specimenMode : 'all',
      yaw: finite('yaw', 20, -360, 360), pitch: finite('pitch', -8, -85, 85),
    };
  }
  function history(view, direction) {
    const source = direction === 'undo' ? 'organismUndo' : 'organismRedo';
    const target = direction === 'undo' ? 'organismRedo' : 'organismUndo';
    const stack = view[source] || []; if (!stack.length) return clone(view);
    return { ...view, organismEdits: clone(stack.at(-1)), [source]: stack.slice(0, -1), [target]: [...(view[target] || []), clone(view.organismEdits || {})].slice(-30) };
  }
  const api = { resolve, describe, normalizeEdits, normalizeView, editState, history };
  global.SynBioOrganismAtlasModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);