/**
 * SynBio Studio — Chassis Studio workbench (pure, testable)
 * Scales: cell → biofilm → consortium
 * Layers: surface display, adhesion skins, live 3D aggregation model
 * Circuits are conceptual cassettes for Circuit Designer.
 */
(function initChassisStudioWorkbench(global) {
  'use strict';

  const Data = (typeof module !== 'undefined' && module.exports)
    ? require('./chassis-studio-data.js')
    : (global.SynBioChassisStudioData || {});

  const SURFACES = [
    { id: 'caso', label: 'Caso', kicker: 'Chasis', work: 'Elegir chasis, escala y programa ambiental/industrial.' },
    { id: 'superficie', label: 'Superficie', kicker: 'Display', work: 'Nanocuerpo, intimina y módulos de envoltura.' },
    { id: 'adhesion', label: 'Adhesión', kicker: 'Piel', work: 'SpyTag/SpyCatcher vs VHH y ensamble 2D/3D.' },
    { id: 'modelo', label: 'Modelo 3D', kicker: 'Atlas', work: 'Atlas bacteriano 3D: capas, órbita y edición en vivo.' },
    { id: 'programas', label: 'Programas', kicker: 'Catálogo', work: 'Casos de piel, re-dressing y mapas de literatura.' },
  ];

  function text(value, fallback = '') {
    const raw = String(value == null ? '' : value).trim();
    return raw || fallback;
  }

  function token(value, fallback = 'part') {
    const out = String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);
    return out || fallback;
  }

  function stableHash(value = '') {
    let hash = 2166136261;
    const source = String(value || 'chassis');
    for (let i = 0; i < source.length; i += 1) {
      hash ^= source.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36).padStart(7, '0').slice(0, 7);
  }

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.max(min, Math.min(max, number));
  }

  function getChassis(id) {
    const list = Data.CHASSIS || [];
    return list.find((item) => item.id === id) || list[0] || { id: 'putida-kt2440', name: 'P. putida', kind: 'industrial', bsl: 'BSL-1' };
  }

  function getAdhesion(id) {
    const list = Data.ADHESION_KITS || [];
    return list.find((item) => item.id === id) || list[0] || { id: 'hybrid-skin', label: 'Híbrido', bond: 'hybrid' };
  }

  function getProgram(id) {
    return (Data.PROGRAMS || []).find((item) => item.id === id) || null;
  }

  function getScale(id) {
    const list = Data.SCALES || [];
    return list.find((item) => item.id === id) || list[0] || { id: 'biofilm', label: 'Biofilm' };
  }

  function modulesFor(ids = []) {
    const catalog = Data.SURFACE_MODULES || [];
    return ids.map((id) => catalog.find((item) => item.id === id)).filter(Boolean);
  }

  function defaultModelState() {
    return {
      yaw: 42,
      pitch: 18,
      zoom: 108,
      explode: 0,
      slice: 100,
      stick: -1,
      count: 0,
      organization: 62,
      shear: 14,
      temperature: 30,
      ph: 72,
      mixAnchor: 34,
      mixProducer: 33,
      mixDisplay: 33,
      isolate: 'all',
      colorMode: 'strain',
      showGrid: false,
      showContacts: true,
      showHull: false,
      showAxes: false,
      preset: 'case',
      playing: false,
      paused: true,
      living: false,
      animate: false,
      atlasV: 5,
      editTool: 'select',
      selectedId: 0,
      seedSalt: 0,
      scene: 'display',
      hiddenLayers: [],
      focusLayer: 'all',
      openedLayer: 'all',
      anatomyEdits: { envelopeSplit: false, omThickness: 0, showLps: false, porins: 0, showRibosomes: true, showPlasmid: true },
      showLabels: true,
      intimin: 72,
      vhh: 68,
      phage: 36,
      diversity: 24,
      fibrinogen: 42,
      spyBlend: 48,
      skinLayers: 2,
      cohesin: 28,
      dockerin: 24,
      cbm: 22,
      enzyme: 20,
      lockedLayer: false,
    };
  }

  function mergeModelState(raw = {}) {
    const incoming = raw && typeof raw === 'object' ? raw : {};
    const merged = { ...defaultModelState(), ...incoming };
    if (Number(incoming.atlasV) !== 5) {
      merged.animate = false;
      merged.playing = false;
      merged.paused = true;
      merged.living = false;
      merged.atlasV = 5;
      if (!Number.isFinite(Number(incoming.zoom)) || Number(incoming.zoom) < 96) merged.zoom = 108;
    } else if (!Object.prototype.hasOwnProperty.call(incoming, 'animate')) {
      merged.animate = false;
      merged.paused = true;
      merged.playing = false;
    } else {
      merged.paused = !merged.animate;
    }
    merged.anatomyEdits = {
      envelopeSplit: false,
      omThickness: 0,
      showLps: false,
      porins: 0,
      showRibosomes: true,
      showPlasmid: true,
      ...(incoming.anatomyEdits && typeof incoming.anatomyEdits === 'object' ? incoming.anatomyEdits : {}),
    };
    return merged;
  }

  function modelFromModules(moduleIds = [], extra = {}) {
    const mods = new Set(moduleIds || []);
    const model = mergeModelState({
      intimin: mods.has('intimin') ? 86 : 14,
      vhh: mods.has('vhh') ? 84 : 12,
      cohesin: mods.has('cohesin') ? 78 : 10,
      dockerin: mods.has('dockerin') ? 74 : 10,
      cbm: mods.has('cbm') ? 70 : 10,
      enzyme: (mods.has('dockerin') || mods.has('cbm') || mods.has('cohesin')) ? 66 : 10,
      spyBlend: (mods.has('spy-tag') || mods.has('spy-catcher')) ? 74 : 20,
      fibrinogen: mods.has('antigen') ? 68 : 28,
      phage: extra.literatureOnly ? 0 : 32,
      lockedLayer: !!extra.literatureOnly,
      animate: false,
      playing: false,
      paused: true,
      atlasV: 5,
      zoom: 108,
      ...extra.model,
    });
    return model;
  }

  function createBlankState() {
    return {
      workspaceTab: 'modelo',
      chassisId: 'ecolik12',
      scaleId: 'cell',
      adhesionId: 'vhh-noncovalent',
      programId: 'empty',
      caseName: 'Sin constructo',
      hypothesis: 'El atlas está vacío. Diseña un circuito en Circuit Designer y pulsa 3D, o abre un ejemplo rápido.',
      seed: 'empty',
      enabledModules: [],
      circuitSignature: '',
      canvasCircuit: null,
      emptyStudio: true,
      model: mergeModelState({
        intimin: 0,
        vhh: 0,
        phage: 0,
        diversity: 0,
        fibrinogen: 0,
        spyBlend: 0,
        skinLayers: 0,
        cohesin: 0,
        dockerin: 0,
        cbm: 0,
        enzyme: 0,
        count: 0,
        emptyStudio: true,
        heroOnly: true,
        zoom: 118,
      }),
    };
  }

  function stateFromProgram(programId) {
    const program = getProgram(programId);
    if (!program) return createBlankState();
    return {
      ...createBlankState(),
      programId: program.id,
      chassisId: program.chassisId,
      scaleId: program.scale,
      adhesionId: program.adhesionId,
      caseName: program.title,
      hypothesis: program.goal,
      seed: program.id,
      enabledModules: [...(program.modules || [])],
      emptyStudio: false,
      circuitSignature: '',
      canvasCircuit: null,
      model: modelFromModules(program.modules, { literatureOnly: !!program.literatureOnly, model: { emptyStudio: false } }),
    };
  }

  function activeModuleIds(input = {}) {
    if (input.emptyStudio || input.programId === 'empty' || input.programId === 'canvas-circuit' || input.circuitSignature) {
      return Array.isArray(input.enabledModules) ? input.enabledModules : [];
    }
    if (Array.isArray(input.enabledModules) && input.enabledModules.length) return input.enabledModules;
    const program = getProgram(input.programId);
    return program?.modules || ['intimin', 'vhh'];
  }

  function analyzeCase(input = {}) {
    const chassis = getChassis(input.chassisId);
    const scale = getScale(input.scaleId);
    const adhesion = getAdhesion(input.adhesionId);
    const program = getProgram(input.programId);
    const modules = modulesFor(activeModuleIds(input));
    const literature = !!program?.literatureOnly;
    const community = scale?.id === 'consortium' || chassis?.kind === 'community';
    const skin = scale?.id === 'biofilm' || adhesion?.id === 'hybrid-skin';
    const score = Math.min(92, 54
      + (community ? 12 : 4)
      + (skin ? 10 : 3)
      + (literature ? 6 : 10)
      + modules.length * 2);
    const verdict = score >= 80 ? 'HOLD · pre-lab sólido' : score >= 68 ? 'HOLD · falta modelo' : 'HOLD · caso incompleto';
    return {
      chassis,
      scale,
      adhesion,
      program,
      modules,
      literature,
      community,
      skin,
      score,
      verdict,
      threshold: 80,
      status: 'conceptual-prelab',
      gates: [
        { id: 'prelab', label: 'Marcado conceptual-prelab', met: true, detail: 'No hay autorización de banco ni de campo.' },
        { id: 'hero', label: 'No es un microbio héroe', met: community || skin, detail: community ? 'El caso usa comunidad o piel.' : 'Sigue centrado en una célula; sube a biofilm o consorcio.' },
        { id: 'adhesion', label: 'Adhesina elegida', met: !!adhesion, detail: adhesion?.label || '' },
        { id: 'model', label: 'Escala con modelo', met: scale?.id !== 'cell' || modules.length >= 2, detail: scale?.label || '' },
        { id: 'field', label: 'Sin liberación / sin killing', met: true, detail: 'Herramientas de suelo y T6SS fuera de este Studio.' },
      ],
    };
  }

  function compareAdhesion() {
    return (Data.ADHESION_KITS || []).map((kit) => ({
      id: kit.id,
      label: kit.label,
      bond: kit.bond,
      reversible: kit.reversible,
      strength: kit.strength,
      use: kit.use,
      compare: kit.compare,
    }));
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function next() {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function adhesionStick(bond) {
    if (bond === 'covalent') return 0.82;
    if (bond === 'hybrid') return 0.74;
    return 0.58;
  }

  function resolveModelParams(input = {}, options = {}) {
    const analysis = analyzeCase(input);
    const model = mergeModelState(input.model);
    const autoCount = analysis.scale?.id === 'consortium' ? 96 : analysis.scale?.id === 'biofilm' ? 64 : 36;
    const requested = Number(options.count) || Number(model.count) || 0;
    const emptyStudio = !options.count && input.emptyStudio !== false && (input.emptyStudio || model.emptyStudio || input.programId === 'empty');
    const allowHero = requested > 0 && requested < 8 && (model.heroOnly || analysis.scale?.id === 'cell');
    const minCount = emptyStudio ? 0 : (allowHero ? 1 : 8);
    const count = emptyStudio ? 0 : clamp(requested > 0 ? requested : autoCount, minCount, 240);
    const baseStick = adhesionStick(analysis.adhesion?.bond);
    const stick = model.stick >= 0 ? model.stick / 100 : baseStick;
    const tempMod = 1 - Math.abs((model.temperature - 30) / 50) * 0.2;
    const phMod = 1 - Math.abs((model.ph / 10 - 7.2) / 3.2) * 0.14;
    const shearMod = 1 - (model.shear / 100) * 0.46;
    const effectiveStick = clamp(stick * tempMod * phMod * shearMod, 0.08, 0.97);
    return {
      analysis,
      model,
      count,
      baseStick,
      stick,
      effectiveStick,
      organization: clamp(model.organization, 0, 100) / 100,
      shear: clamp(model.shear, 0, 100) / 100,
    };
  }

  function pickStrain(u, strains, weights) {
    const total = weights.reduce((sum, value) => sum + value, 0) || 1;
    let cursor = u * total;
    for (let i = 0; i < strains.length; i += 1) {
      cursor -= weights[i] || 0;
      if (cursor <= 0) return strains[i];
    }
    return strains[strains.length - 1];
  }

  function particleColor(particle, mode, compactness) {
    if (mode === 'layer') {
      const t = clamp((particle.z + 50) / 100, 0, 1);
      const r = Math.round(56 + t * 180);
      const g = Math.round(120 + (1 - t) * 80);
      const b = Math.round(255 - t * 90);
      return `rgb(${r},${g},${b})`;
    }
    if (mode === 'clustered') return particle.clustered ? '#3fb950' : '#f0883e';
    if (mode === 'heat') {
      const hot = compactness >= 70 ? 1 : compactness >= 50 ? 0.55 : 0.25;
      const glow = particle.clustered ? hot : hot * 0.35;
      const r = Math.round(80 + glow * 175);
      const g = Math.round(40 + glow * 60);
      const b = Math.round(180 - glow * 90);
      return `rgb(${r},${g},${b})`;
    }
    return particle.color;
  }

  function projectPoint(x, y, z, view = {}) {
    const yaw = (Number(view.yaw) || 0) * Math.PI / 180;
    const pitch = (Number(view.pitch) || 0) * Math.PI / 180;
    const zoom = clamp(Number(view.zoom) || 112, 40, 220) / 100;
    const explode = clamp(Number(view.explode) || 0, 0, 100) / 100;
    const ex = x * (1 + explode * 0.85);
    const ey = y * (1 + explode * 0.85);
    const ez = z * (1 + explode * 0.85);
    const x1 = ex * Math.cos(yaw) - ez * Math.sin(yaw);
    const z1 = ex * Math.sin(yaw) + ez * Math.cos(yaw);
    const y2 = ey * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = ey * Math.sin(pitch) + z1 * Math.cos(pitch);
    const persp = 240 / (240 + z2);
    return {
      sx: 260 + x1 * zoom * persp * 1.22,
      sy: 168 + y2 * zoom * persp * 0.98,
      depth: z2,
      scale: persp,
    };
  }

  function getModelView(input = {}) {
    const model = mergeModelState(input.model);
    return {
      yaw: model.yaw,
      pitch: model.pitch,
      zoom: model.zoom,
      explode: model.explode,
      slice: model.slice,
      isolate: model.isolate,
      colorMode: model.colorMode,
      showGrid: model.showGrid !== false,
      showContacts: model.showContacts !== false,
      showHull: !!model.showHull,
      showAxes: model.showAxes !== false,
      hiddenLayers: Array.isArray(model.hiddenLayers) ? model.hiddenLayers : [],
      focusLayer: model.focusLayer || 'all',
      openedLayer: model.openedLayer || model.focusLayer || 'all',
      anatomyEdits: model.anatomyEdits && typeof model.anatomyEdits === 'object' ? model.anatomyEdits : {},
      showLabels: model.showLabels !== false,
      selectedId: model.selectedId || 0,
      selectedPart: model.selectedPart || null,
      hoverPart: model.hoverPart || null,
    };
  }

  function svgText(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function actorLayerId(kind) {
    if (kind === 'intimin' || kind === 'vhh' || kind === 'vhh-mut') return 'display';
    if (kind === 'phage') return 'phage';
    if (kind === 'spy' || kind === 'sheet') return 'adhesion';
    if (kind === 'skin') return 'skin';
    if (kind === 'cohesin' || kind === 'dockerin' || kind === 'cbm' || kind === 'enzyme' || kind === 'cargo') return 'redress';
    if (kind === 'transmutation') return 'mutation';
    if (kind === 'ghost' || kind === 'lock') return 'locked';
    if (kind === 'promoter' || kind === 'rbs' || kind === 'terminator' || kind === 'origin' || kind === 'operator' || kind === 'marker' || kind === 'sgrna') return 'nucleoid';
    if (kind === 'reporter') return 'cytoplasm';
    if (kind === 'im') return 'im';
    if (kind === 'om') return 'om';
    if (kind === 'periplasm') return 'periplasm';
    if (kind === 'peptidoglycan') return 'peptidoglycan';
    if (kind === 'lps') return 'lps';
    if (kind === 'porin') return 'porin';
    if (kind === 'ribosome') return 'ribosome';
    if (kind === 'plasmid') return 'plasmid';
    if (kind === 'inclusion') return 'inclusion';
    if (kind === 'secretion') return 'secretion';
    return 'consortium';
  }

  function anatomyFamily(id) {
    const families = Data.ANATOMY_FAMILIES || {};
    return families[id] || [id];
  }

  function phenotypeOpenLayer(intent = '') {
    if (intent === 'expression-reporter') return 'cytoplasm';
    if (intent === 'surface-display') return 'display';
    if (intent === 'secreted-enzyme') return 'redress';
    if (intent === 'biofilm-adhesion') return 'adhesion';
    if (intent === 'incomplete' || intent === 'crispr') return 'nucleoid';
    if (intent === 'phage') return 'phage';
    return '';
  }

  function layerHidden(view, id) {
    return (view.hiddenLayers || []).includes(id);
  }

  function layerDim(view, id) {
    const focus = view.focusLayer || 'all';
    if (!focus || focus === 'all') return false;
    return !anatomyFamily(focus).includes(id);
  }

  function layerOpacity(view, id, base) {
    if (layerHidden(view, id)) return 0;
    if (layerDim(view, id)) return base * 0.14;
    return base;
  }

  function anatomyCensus(model = {}) {
    const actors = model.actors || [];
    const particles = model.particles || [];
    const countKind = (kinds) => actors.filter((item) => kinds.includes(item.kind)).length;
    return {
      nucleoid: particles.length + countKind(['promoter', 'rbs', 'terminator', 'origin', 'operator', 'marker', 'sgrna']),
      cytoplasm: particles.length + countKind(['reporter']),
      membrane: particles.length,
      im: particles.length,
      periplasm: particles.length,
      peptidoglycan: particles.length,
      om: particles.length,
      lps: particles.length,
      porin: particles.length + countKind(['porin']) + Number(model.anatomyEdits?.porins || 0),
      secretion: countKind(['intimin', 'secretion', 'cohesin', 'enzyme']),
      ribosome: particles.length * (model.anatomyEdits?.showRibosomes === false ? 0 : 8),
      plasmid: particles.length + countKind(['origin']),
      inclusion: Number(model.phenotype?.strength) < 0.4 ? particles.length : countKind(['inclusion']),
      flagella: particles.length,
      pili: particles.length,
      display: countKind(['intimin', 'vhh', 'vhh-mut']),
      phage: countKind(['phage']),
      adhesion: countKind(['spy', 'sheet']),
      skin: countKind(['skin']),
      redress: countKind(['cohesin', 'dockerin', 'cbm', 'enzyme', 'cargo']),
      consortium: particles.length,
      contacts: (model.contacts || []).length,
      mutation: countKind(['transmutation']),
      locked: countKind(['ghost', 'lock']),
    };
  }

  function describeAnatomy(model = {}, viewInput = {}) {
    const view = { ...getModelView({ model: viewInput }), ...viewInput };
    const hidden = new Set(view.hiddenLayers || model.hiddenLayers || []);
    const focus = view.focusLayer || model.focusLayer || 'all';
    const census = anatomyCensus(model);
    const groupFocus = (Data.ANATOMY_GROUPS || []).some((item) => item.id === focus);
    return (Data.ANATOMY_LAYERS || []).map((layer) => ({
      id: layer.id,
      label: layer.label,
      work: layer.work,
      group: layer.group || 'community',
      count: census[layer.id] || 0,
      hidden: hidden.has(layer.id),
      focused: focus === layer.id || (groupFocus && layer.group === focus) || (view.openedLayer || '') === layer.id,
      opened: (view.openedLayer || focus) === layer.id,
      editable: !!(Data.ANATOMY_EDITS || {})[layer.id],
    }));
  }

  function describeAnatomyLesson(model = {}, viewInput = {}, chassisId = '') {
    const view = { ...getModelView({ model: { ...model, ...(viewInput || {}) } }), ...viewInput };
    const intent = model.phenotype?.intent || model.canvasIngest?.phenotype?.intent || '';
    let layerId = view.openedLayer && view.openedLayer !== 'all'
      ? view.openedLayer
      : (view.focusLayer && view.focusLayer !== 'all' ? view.focusLayer : (model.selectedPart?.layer || ''));
    if (!layerId || layerId === 'all') layerId = phenotypeOpenLayer(intent);
    const focusGroup = (Data.ANATOMY_GROUPS || []).find((item) => item.id === (view.focusLayer || layerId));
    const groupMeta = (Data.ANATOMY_GROUPS || []).find((item) => item.id === layerId);
    if (groupMeta?.lesson) layerId = groupMeta.lesson;
    const layer = (Data.ANATOMY_LAYERS || []).find((item) => item.id === layerId) || null;
    const part = (Data.ATLAS_PARTS || {})[layerId] || (layerId ? { title: layer?.label || layerId, work: layer?.work || '' } : atlasPartInfo(model.selectedPart?.kind || ''));
    const chassis = getChassis(chassisId || model.chassisId);
    const phenotype = model.phenotype || model.canvasIngest?.phenotype || {};
    const census = anatomyCensus(model);
    const count = layer ? (census[layer.id] || 0) : 0;
    const empty = !(model.particles || []).length;
    const edits = Data.ANATOMY_EDITS?.[layerId] || [];
    const liveEdits = model.anatomyEdits || view.anatomyEdits || {};
    const circuitNames = model.canvasIngest?.names || [];
    let circuitNote = empty
      ? 'No hay célula todavía. Pulsa 3D con un circuito o abre un ejemplo para poblar esta capa.'
      : 'Esta capa está presente en el bacilo, aunque el cassette no la toque.';
    if (!empty && layerId) {
      if (['membrane', 'om', 'im', 'periplasm', 'peptidoglycan', 'lps', 'porin', 'secretion'].includes(layerId)) {
        if (phenotype.intent === 'surface-display' || census.display > 0) {
          circuitNote = 'El cassette pide display de superficie: la proteína tiene que cruzar IM → periplasma → OM. Sin promotor o sin señal, esta envoltura se ve pero no exporta.';
        } else if (phenotype.intent === 'secreted-enzyme' || census.redress > 0) {
          circuitNote = 'La enzima o el CBM salen al exterior: cruzan IM y periplasma y se anclan fuera. Esta envoltura sí trabaja el cassette.';
        } else if (phenotype.intent === 'expression-reporter') {
          circuitNote = `El fenotipo es citoplasmático (${phenotype.glow?.label || 'reporter'}). La envoltura se queda nativa: no hace falta anclar nada en la OM.`;
        } else if (phenotype.intent === 'incomplete') {
          circuitNote = 'El constructo está incompleto. La envoltura se dibuja, pero no hay carga que exportar ni anclar.';
        }
      } else if (layerId === 'cytoplasm' || layerId === 'ribosome') {
        circuitNote = phenotype.glow
          ? `El reporter ${phenotype.glow.label || ''} se acumula aquí. Los ribosomas solo traducen si el cassette trae RBS.`
          : (circuitNames.some((name) => /rbs|b0034/i.test(name))
            ? 'Hay RBS: los ribosomas pueden traducir el CDS.'
            : 'La anatomia del huesped no demuestra expresion del cassette. Las senales de inicio y el contexto de traduccion deben evaluarse por separado.');
      } else if (layerId === 'nucleoid' || layerId === 'plasmid') {
        circuitNote = circuitNames.length
          ? `Leído del canvas: ${circuitNames.slice(0, 5).join(' · ')}. El 3D no copia esos glifos sobre el nucleoide: construye el fenotipo.`
          : 'Sin cassette el nucleoide es solo el cromosoma del huésped.';
      } else if (layerId === 'display') {
        circuitNote = census.display
          ? `Hay ${census.display} piezas de superficie (intimina / VHH). Se anclan en la OM, no en el citoplasma.`
          : 'No hay display. Si el circuito pedía VHH o intimina, falta promotor, RBS o ancla OM.';
      } else if (layerId === 'redress') {
        circuitNote = census.redress
          ? `Hay ${census.redress} módulos de re-dressing (cohesina / dockerina / CBM / enzima) anclados fuera.`
          : 'No hay re-dressing. Si el circuito pedía enzima o CBM, falta exportarla a la superficie.';
      }
    }
    const teach = [];
    if (layerId === 'membrane' || layerId === 'om' || layerId === 'im' || layerId === 'periplasm') {
      teach.push(`${chassis?.name || 'Este chasis'} es ${chassis?.envelope || 'Gram-negativa'}. «Membrana» aquí no es una piel única: hay membrana interna, periplasma con peptidoglicano y membrana externa con LPS.`);
      teach.push('El display (intimina, VHH, cohesina) se inserta en la OM. El reporter fluorescente no: se queda en el citoplasma. Si abres Envoltura y pulsas Separar, el atlas dibuja las tres hojas.');
      teach.push('Editar esta capa cambia el modelo 3D (grosor de OM, LPS, porinas). No es un protocolo de laboratorio ni una receta de campo.');
    } else if (part.work) {
      teach.push(part.work);
      if (layer?.work && layer.work !== part.work) teach.push(layer.work);
    } else if (layer?.work) {
      teach.push(layer.work);
    }
    const facts = [
      { label: 'Chasis', value: chassis?.name || 'sin chasis' },
      { label: 'Envoltura', value: chassis?.envelope || '—' },
      { label: 'Piezas', value: String(count) },
      { label: 'Fenotipo', value: phenotype.title || (empty ? 'atlas vacío' : 'huésped nativo') },
    ];
    if (liveEdits.envelopeSplit) facts.push({ label: 'Corte', value: 'IM / periplasma / OM separados' });
    if (Number(liveEdits.omThickness) > 0) facts.push({ label: 'OM', value: `grosor +${liveEdits.omThickness}` });
    if (liveEdits.showLps) facts.push({ label: 'LPS', value: 'visible' });
    if (Number(liveEdits.porins) > 0) facts.push({ label: 'Porinas', value: String(liveEdits.porins) });
    return {
      layerId: layerId || '',
      title: focusGroup?.label || layer?.label || part.title || 'Atlas bacteriano',
      kicker: focusGroup ? `${focusGroup.label} · solo este sistema` : (layer ? ((Data.ANATOMY_GROUPS || []).find((item) => item.id === layer.group)?.label || layer.group) : 'Vista completa'),
      group: layer?.group || '',
      detail: part.work || layer?.work || 'Toca una capa a la izquierda o una pieza en el bacilo.',
      teach,
      facts,
      circuitNote,
      chassisNote: chassis ? `${chassis.role || ''} · ${chassis.notes || ''}`.trim() : '',
      edits: edits.map((item) => ({
        ...item,
        active: (item.id === 'split-envelope' && !!liveEdits.envelopeSplit)
          || (item.id === 'toggle-lps' && !!liveEdits.showLps)
          || (item.id === 'toggle-ribosomes' && liveEdits.showRibosomes !== false)
          || (item.id === 'toggle-plasmid' && liveEdits.showPlasmid !== false)
          || (item.id === 'add-porins' && Number(liveEdits.porins) > 0),
      })),
      related: anatomyFamily(layerId).filter((id) => id !== layerId).map((id) => {
        const rel = (Data.ANATOMY_LAYERS || []).find((item) => item.id === id);
        return { id, label: rel?.label || id };
      }),
      present: count > 0,
      count,
      empty,
    };
  }

  function atlasPartInfo(kind = '') {
    const catalog = Data.ATLAS_PARTS || {};
    return catalog[kind] || { kind: kind || '', layer: kind || '', title: kind || 'Sin seleccion', work: 'Funcion no catalogada; no inferida.' };
  }

  function describeAtlasInventory(hits = [], model = {}) {
    const unique = new Map();
    hits.forEach(hit => {
      if (!hit.partId || unique.has(hit.partId)) return;
      const info = atlasPartInfo(hit.kind);
      const actor = (model.actors || []).find(item => item.id === hit.actorId);
      unique.set(hit.partId, {
        partId: hit.partId, kind: hit.kind, layer: hit.layer || info.layer,
        id: hit.id, actorId: hit.actorId, sourcePartId: actor?.sourcePartId,
        title: hit.title || actor?.label || info.title,
        work: hit.work || info.work,
        source: actor?.source || 'anatomia-esquematica',
      });
    });
    return [...unique.values()];
  }

  function describeSelection(model = {}) {
    const particle = (model.particles || []).find((item) => Number(item.id) === Number(model.selectedId));
    const attached = (model.actors || []).filter((item) => Number(item.hostId) === Number(model.selectedId));
    const part = model.selectedPart && typeof model.selectedPart === 'object' ? model.selectedPart : null;
    const info = atlasPartInfo(part?.kind || (particle ? 'cell' : ''));
    if (!particle && !part) {
      const ingest = model.canvasIngest;
      if (ingest?.mapped) {
        return {
          title: ingest.title || 'Cassette del canvas',
          detail: ingest.summary || 'Este bacilo lleva el circuito que diseñaste, no el caso genérico.',
          modules: ingest.names || [],
          strain: '',
          clustered: false,
          pinned: false,
          kind: 'nucleoid',
          layer: 'nucleoid',
        };
      }
      return {
        title: 'Atlas bacteriano',
        detail: 'Toca un flagelo, un pilus, el nucleoide, una proteína o una célula. La ficha dice qué es, como en un atlas anatómico.',
        modules: [],
        strain: '',
        clustered: false,
        pinned: false,
        kind: '',
        layer: '',
      };
    }
    const hostLabel = particle ? `${particle.label || particle.strain} · célula ${particle.id}` : '';
    const isPiece = part && part.kind && part.kind !== 'cell';
    const selectedActor = (model.actors || []).find(item => item.id === part?.actorId);
    return {
      title: isPiece ? (part.title || info.title) : (hostLabel || info.title),
      detail: isPiece ? (part.work || info.work) : (particle?.clustered ? 'Integrada en el agregado. Clic en una pieza para inspeccionarla.' : 'Libre / no anclada. Clic en una pieza para inspeccionarla.'),
      sourcePartId: selectedActor?.sourcePartId,
      source: selectedActor?.source || 'anatomia-esquematica',
      modules: attached.map((item) => item.label || item.kind),
      strain: particle?.strain || '',
      clustered: !!particle?.clustered,
      pinned: !!particle?.pinned,
      id: particle?.id,
      kind: isPiece ? part.kind : 'cell',
      layer: isPiece ? (part.layer || info.layer) : 'consortium',
      host: isPiece ? hostLabel : '',
      partId: part?.partId || '',
    };
  }

  function applyAnatomyLayer(model = {}, layerId = 'all', action = 'focus') {
    const current = mergeModelState(model);
    const hidden = new Set(current.hiddenLayers || []);
    const info = atlasPartInfo(layerId);
    const layer = (Data.ANATOMY_LAYERS || []).find((item) => item.id === layerId);
    const part = layerId && layerId !== 'all' ? {
      kind: info.kind || layerId,
      layer: layerId,
      title: layer?.label || info.title,
      work: info.work || layer?.work || '',
      partId: `anatomy:${layerId}`,
    } : null;
    if (action === 'reset' || (layerId === 'all' && action !== 'toggle')) {
      return mergeModelState({
        ...current,
        hiddenLayers: [],
        focusLayer: 'all',
        openedLayer: 'all',
        selectedPart: null,
        explode: current.explode,
      });
    }
    if (action === 'toggle') {
      if (hidden.has(layerId)) hidden.delete(layerId);
      else {
        hidden.add(layerId);
        if (current.focusLayer === layerId) current.focusLayer = 'all';
        if (current.openedLayer === layerId) current.openedLayer = 'all';
      }
      return mergeModelState({ ...current, hiddenLayers: [...hidden] });
    }
    if (action === 'solo' || action === 'group' || action === 'open') {
      const group = (Data.ANATOMY_GROUPS || []).find((item) => item.id === layerId);
      const lessonId = group?.lesson || layerId;
      const keep = new Set(anatomyFamily(layerId));
      const rest = (Data.ANATOMY_LAYERS || []).map((item) => item.id).filter((id) => !keep.has(id));
      const lessonPart = atlasPartInfo(lessonId);
      const lessonLayer = (Data.ANATOMY_LAYERS || []).find((item) => item.id === lessonId);
      const envelope = keep.has('membrane') || keep.has('om') || keep.has('im');
      const interior = keep.has('cytoplasm') || keep.has('nucleoid') || keep.has('ribosome');
      return mergeModelState({
        ...current,
        hiddenLayers: rest,
        focusLayer: layerId,
        openedLayer: lessonId,
        zoom: Math.max(Number(current.zoom) || 0, envelope || interior ? 148 : 132),
        anatomyEdits: {
          ...(current.anatomyEdits || {}),
          envelopeSplit: envelope ? true : !!(current.anatomyEdits || {}).envelopeSplit,
          showLps: envelope ? true : !!(current.anatomyEdits || {}).showLps,
          porins: envelope ? Math.max(Number((current.anatomyEdits || {}).porins) || 0, 10) : Number((current.anatomyEdits || {}).porins) || 0,
          showRibosomes: interior ? true : (current.anatomyEdits || {}).showRibosomes !== false,
          showPlasmid: interior ? true : (current.anatomyEdits || {}).showPlasmid !== false,
        },
        selectedPart: {
          kind: lessonPart.kind || lessonId,
          layer: lessonId,
          title: group?.label || lessonLayer?.label || lessonPart.title,
          work: group?.work || lessonPart.work || lessonLayer?.work || '',
          partId: `anatomy:${lessonId}`,
        },
      });
    }
    if (current.focusLayer === layerId) {
      return mergeModelState({ ...current, focusLayer: 'all', openedLayer: 'all', selectedPart: null });
    }
    hidden.delete(layerId);
    return mergeModelState({ ...current, hiddenLayers: [...hidden], focusLayer: layerId, openedLayer: layerId, selectedPart: part });
  }

  function applyAnatomyEdit(model = {}, layerId = '', editId = '') {
    const current = mergeModelState(model);
    const edits = { ...(current.anatomyEdits || {}) };
    if (editId === 'split-envelope') edits.envelopeSplit = !edits.envelopeSplit;
    else if (editId === 'thicken-om') edits.omThickness = Math.min(5, (Number(edits.omThickness) || 0) + 1);
    else if (editId === 'thin-om') edits.omThickness = Math.max(0, (Number(edits.omThickness) || 0) - 1);
    else if (editId === 'toggle-lps') edits.showLps = !edits.showLps;
    else if (editId === 'add-porins') edits.porins = Math.min(24, (Number(edits.porins) || 0) + 6);
    else if (editId === 'clear-porins') edits.porins = 0;
    else if (editId === 'toggle-ribosomes') edits.showRibosomes = edits.showRibosomes === false;
    else if (editId === 'toggle-plasmid') edits.showPlasmid = edits.showPlasmid === false;
    return mergeModelState({
      ...current,
      anatomyEdits: edits,
      openedLayer: layerId || current.openedLayer,
      focusLayer: layerId || current.focusLayer,
    });
  }

  function connectedIslands(particles, threshold = 24) {
    const clustered = particles.filter((item) => item.clustered);
    const parent = clustered.map((_, index) => index);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const limit = threshold * threshold;
    for (let i = 0; i < clustered.length; i += 1) {
      for (let j = i + 1; j < clustered.length; j += 1) {
        const dx = clustered[i].x - clustered[j].x;
        const dy = clustered[i].y - clustered[j].y;
        const dz = clustered[i].z - clustered[j].z;
        if (dx * dx + dy * dy + dz * dz <= limit) {
          const a = find(i);
          const b = find(j);
          if (a !== b) parent[a] = b;
        }
      }
    }
    const roots = new Set(clustered.map((_, index) => find(index)));
    return roots.size || (particles.length ? 1 : 0);
  }

  function collectContacts(particles, limit = 480) {
    const maxDist = 22 * 22;
    const contacts = [];
    for (let i = 0; i < particles.length; i += 1) {
      for (let j = i + 1; j < particles.length; j += 1) {
        const dx = particles[i].x - particles[j].x;
        const dy = particles[i].y - particles[j].y;
        const dz = particles[i].z - particles[j].z;
        const dist = dx * dx + dy * dy + dz * dz;
        if (dist <= maxDist) {
          const quality = particles[i].clustered && particles[j].clustered ? 'ok' : 'weak';
          contacts.push({ id: contacts.length + 1, from: particles[i].id, to: particles[j].id, dist, quality });
          if (contacts.length >= limit) return contacts;
        }
      }
    }
    return contacts;
  }

  function simulateConsortium(input = {}, options = {}) {
    const resolved = resolveModelParams(input, options);
    const analysis = resolved.analysis;
    const modelState = resolved.model;
    const count = resolved.count;
    if (!count) {
      return {
        seed: 'empty',
        stick: 0,
        compactness: 0,
        strains: [],
        particles: [],
        clusteredCount: 0,
        freeCount: 0,
        islands: 0,
        contacts: [],
        contactCount: 0,
        thickness: 0,
        segregation: 0,
        scaleId: analysis.scale?.id || 'cell',
        chassisId: analysis.chassis?.id || '',
        chassisName: analysis.chassis?.name || '',
        morphology: analysis.chassis?.morphology || null,
        geometry: 'empty',
        ecosystem: {
          integration: 0,
          transmutations: 0,
          displayFit: 0,
          dockFit: 0,
          enzymeFit: 0,
          spyFit: 0,
          stress: 0,
          grade: 'empty',
          label: 'Sin constructo',
          tone: '#8b949e',
        },
        actors: [],
        summary: 'El atlas está vacío. Diseña un circuito en Circuit Designer y pulsa 3D, o abre un ejemplo rápido.',
        empty: true,
      };
    }
    const seed = parseInt(stableHash(`${input.programId}|${input.chassisId}|${input.adhesionId}|${input.scaleId}|${modelState.seedSalt || 0}`), 36) >>> 0;
    const rand = mulberry32(seed);
    const fromCanvas = !input.sceneOverride && !!(input.circuitSignature || input.programId === 'canvas-circuit' || input.canvasCircuit);
    const strains = analysis.scale?.id === 'consortium'
      ? [
        { id: 'anchor', label: 'Ancla', color: '#58a6ff' },
        { id: 'producer', label: 'Productor', color: '#3fb950' },
        { id: 'display', label: 'Display', color: '#d2a8ff' },
      ]
      : [
        { id: 'skin', label: String(analysis.chassis?.name || 'Host').split(' ')[0], color: '#79c0ff' },
        { id: 'contact', label: String(analysis.adhesion?.label || 'Adhesina').split(' ')[0], color: '#f0883e' },
      ];
    const weights = analysis.scale?.id === 'consortium'
      ? [modelState.mixAnchor, modelState.mixProducer, modelState.mixDisplay]
      : [modelState.mixAnchor, modelState.mixProducer];
    const particles = [];
    const scaleId = analysis.scale?.id || 'biofilm';
    const org = resolved.organization;
    const glowColor = modelState.phenotype?.glow?.color || '';
    if (count === 1) {
      const strain = strains[0];
      particles.push({
        id: 1,
        strain: strain.id,
        label: strain.label,
        color: glowColor || strain.color,
        x: 0,
        y: 0,
        z: 0,
        clustered: true,
      });
    }
    for (let i = particles.length; i < count; i += 1) {
      const u1 = rand();
      const u2 = rand();
      const u3 = rand();
      const u4 = rand();
      const u5 = rand();
      const u6 = rand();
      const strain = pickStrain(u2, strains, weights);
      const clustered = u1 < resolved.effectiveStick;
      let x = 0;
      let y = 0;
      let z = 0;
      if (scaleId === 'cell') {
        const theta = u3 * Math.PI * 2;
        const phi = Math.acos(2 * u4 - 1);
        const bump = clustered ? 1.1 : 0.88 + u5 * 0.08;
        x = Math.cos(theta) * Math.sin(phi) * 44 * bump;
        y = Math.sin(theta) * Math.sin(phi) * 30 * bump;
        z = Math.cos(phi) * 38 * bump;
      } else if (scaleId === 'biofilm') {
        const cols = Math.ceil(Math.sqrt(count));
        const row = Math.floor(i / cols);
        const col = i % cols;
        const latticeX = (col - cols / 2) * 13;
        const latticeY = (row - cols / 2) * 13;
        const freeX = (u3 - 0.5) * 150;
        const freeY = (u4 - 0.5) * 150;
        x = latticeX * org + freeX * (1 - org);
        y = latticeY * org + freeY * (1 - org);
        z = clustered ? u5 * 18 * (1 - resolved.shear * 0.5) : 8 + u5 * 34;
        if (!clustered) {
          x *= 1.18;
          y *= 1.18;
        }
      } else {
        const centers = [
          { x: -38, y: -16, z: 8 },
          { x: 34, y: -10, z: -8 },
          { x: 6, y: 30, z: 12 },
        ];
        const strainIndex = Math.max(0, strains.findIndex((item) => item.id === strain.id));
        const home = clustered
          ? centers[strainIndex % centers.length]
          : { x: (u3 - 0.5) * 130, y: (u4 - 0.5) * 100, z: (u5 - 0.5) * 56 };
        const spread = clustered ? 16 + (1 - org) * 24 : 36 + resolved.shear * 28;
        x = home.x + (u3 - 0.5) * spread * 2;
        y = home.y + (u4 - 0.5) * spread * 2;
        z = home.z + (u6 - 0.5) * spread;
      }
      particles.push({
        id: i + 1,
        strain: strain.id,
        label: strain.label,
        color: strain.color,
        x: Math.round(x),
        y: Math.round(y),
        z: Math.round(z),
        clustered,
      });
    }
    const clusteredCount = particles.filter((item) => item.clustered).length;
    const compactness = Math.round((clusteredCount / Math.max(1, particles.length)) * 100);
    const zs = particles.map((item) => item.z);
    const thickness = Math.round((Math.max(...zs) - Math.min(...zs)) || 1);
    const contacts = collectContacts(particles);
    const islands = connectedIslands(particles);
    const strainCounts = {};
    particles.forEach((item) => { strainCounts[item.strain] = (strainCounts[item.strain] || 0) + 1; });
    const mixValues = Object.values(strainCounts);
    const maxShare = Math.max(...mixValues, 1) / particles.length;
    const segregation = Math.round(maxShare * 100);
    const ecosystem = scoreEcosystem(modelState, particles, contacts);
    const actors = fromCanvas ? [] : buildSceneActors(modelState, particles, seed, ecosystem);
    const summary = fromCanvas
      ? (input.hypothesis || 'El atlas construye el fenotipo de la célula, no copia el dibujo del canvas.')
      : ecosystem.grade === 'perfect'
        ? 'Conexión perfecta: intimina, VHH y adhesinas están integradas. El ecosistema responde vivo.'
        : ecosystem.grade === 'stable'
          ? 'Integración estable. Ajusta display, Spy o re-dressing y verás la reacción al instante.'
          : ecosystem.grade === 'weak'
            ? 'Conexión débil: hay deriva de superficie. Sube anclaje o baja diversidad para cerrar el encaje.'
            : 'Mala conexión: aparecen transmutaciones en la envoltura. Recablea intimina/VHH o cohesina/dockerina.';
    return {
      seed: seed.toString(36),
      stick: resolved.effectiveStick,
      compactness,
      strains,
      particles,
      clusteredCount,
      freeCount: particles.length - clusteredCount,
      islands,
      contacts,
      contactCount: contacts.length,
      thickness,
      segregation,
      scaleId,
      chassisId: analysis.chassis?.id || '',
      chassisName: analysis.chassis?.name || '',
      morphology: analysis.chassis?.morphology || null,
      geometry: scaleId,
      ecosystem,
      actors,
      summary,
      empty: false,
      phenotype: modelState.phenotype || null,
    };
  }

  function ratioFit(a, b) {
    const x = Math.max(0, Number(a) || 0);
    const y = Math.max(0, Number(b) || 0);
    if (x + y < 1) return 1;
    return Math.min(x, y) / Math.max(x, y);
  }

  function scoreEcosystem(modelState = {}, particles = [], contacts = []) {
    const displayFit = ratioFit(modelState.intimin, modelState.vhh);
    const dockFit = ratioFit(modelState.cohesin, modelState.dockerin);
    const enzymeFit = ratioFit(modelState.cbm, modelState.enzyme);
    const spyFit = 1 - Math.abs((modelState.spyBlend || 0) / 100 - (modelState.organization || 0) / 100) * 0.55;
    const mixBalance = 1 - Math.abs((modelState.mixAnchor || 33) - 33) / 120 - Math.abs((modelState.mixProducer || 33) - 33) / 120;
    const stress = (Math.abs((modelState.temperature || 30) - 30) / 42)
      + (Math.abs((modelState.ph || 72) / 10 - 7.2) / 4.2)
      + ((modelState.shear || 0) / 220);
    const diversityPenalty = ((modelState.diversity || 0) / 100) * (1 - displayFit);
    const contactDensity = contacts.length / Math.max(1, particles.length);
    const integration = clamp(Math.round(
      40
      + displayFit * 18
      + dockFit * 10
      + enzymeFit * 8
      + spyFit * 10
      + mixBalance * 8
      + Math.min(10, contactDensity * 7)
      - stress * 16
      - diversityPenalty * 18
    ), 4, 99);
    const band = integration >= 82
      ? { grade: 'perfect', label: 'Conexión perfecta · módulos integrados', tone: '#3fb950' }
      : integration >= 68
        ? { grade: 'stable', label: 'Integración estable · el ecosistema aguanta', tone: '#58a6ff' }
        : integration >= 50
          ? { grade: 'weak', label: 'Conexión débil · posible deriva', tone: '#e3b341' }
          : { grade: 'transmutation', label: 'Mala conexión · transmutaciones', tone: '#f85149' };
    const transmutations = Math.max(0, Math.round((82 - integration) / 8 * (0.35 + (modelState.diversity || 0) / 100)));
    return {
      integration,
      transmutations,
      displayFit: Math.round(displayFit * 100),
      dockFit: Math.round(dockFit * 100),
      enzymeFit: Math.round(enzymeFit * 100),
      spyFit: Math.round(clamp(spyFit, 0, 1) * 100),
      stress: Math.round(clamp(stress, 0, 1) * 100),
      ...band,
    };
  }

  function outward(point, dist) {
    const len = Math.max(1, Math.hypot(point.x, point.y, point.z));
    return {
      x: point.x + (point.x / len) * dist,
      y: point.y + (point.y / len) * dist,
      z: point.z + (point.z / len) * dist,
    };
  }

  function scatterHosts(rand, particles, total) {
    const pool = particles || [];
    const n = Math.max(0, Math.min(total, Math.max(0, pool.length * 4)));
    const out = [];
    if (!pool.length) return out;
    for (let i = 0; i < n; i += 1) {
      out.push(pool[Math.floor(rand() * pool.length)]);
    }
    return out;
  }

  function buildSceneActors(modelState, particles, seed, ecosystem) {
    const rand = mulberry32((seed ^ 0xC0FFEE11) >>> 0);
    const actors = [];
    let id = 1000;
    const push = (actor) => { actors.push({ id: id += 1, ...actor }); };
    const pop = particles.length;
    scatterHosts(rand, particles, Math.round(clamp(modelState.intimin, 0, 100) / 100 * pop * 1.8)).forEach((host) => {
      const tip = outward(host, 11 + rand() * 4);
      push({ kind: 'intimin', hostId: host.id, x: tip.x, y: tip.y, z: tip.z, ox: host.x, oy: host.y, oz: host.z, color: '#7ee787', strain: host.strain, label: 'Intimina-OM' });
    });
    scatterHosts(rand, particles, Math.round(clamp(modelState.vhh, 0, 100) / 100 * pop * 2.1)).forEach((host) => {
      const tip = outward(host, 14 + rand() * 5);
      const mutant = rand() < (modelState.diversity || 0) / 100;
      push({
        kind: mutant ? 'vhh-mut' : 'vhh',
        hostId: host.id,
        x: tip.x, y: tip.y, z: tip.z, ox: host.x, oy: host.y, oz: host.z,
        color: mutant ? '#d2a8ff' : '#ff7b72',
        strain: host.strain,
        label: mutant ? 'VHH mutado' : 'VHH',
      });
    });
    const phageN = Math.round(clamp(modelState.phage, 0, 100) / 100 * 64);
    for (let i = 0; i < phageN; i += 1) {
      push({
        kind: 'phage',
        x: (rand() - 0.5) * 160,
        y: (rand() - 0.5) * 110,
        z: (rand() - 0.5) * 100,
        color: '#79c0ff',
        label: 'Fago · selección conceptual',
      });
    }
    if ((modelState.fibrinogen || 0) > 8) {
      const size = 28 + (modelState.fibrinogen / 100) * 42;
      push({ kind: 'sheet', x: 0, y: 50, z: 0, size, color: '#e3b341', label: 'Plano fibrinógeno' });
    }
    const layers = clamp(Math.round(modelState.skinLayers || 0), 0, 4);
    for (let layer = 1; layer <= layers; layer += 1) {
      push({ kind: 'skin', x: 0, y: 36 + layer * 8, z: 0, size: 34 + layer * 4, color: '#3fb950', label: `Capa piel ${layer}` });
    }
    const spyN = Math.round(clamp(modelState.spyBlend, 0, 100) / 100 * Math.min(72, Math.max(8, pop)));
    const clustered = particles.filter((item) => item.clustered);
    for (let i = 0; i < spyN && clustered.length >= 2; i += 1) {
      const a = clustered[Math.floor(rand() * clustered.length)];
      const b = clustered[Math.floor(rand() * clustered.length)];
      if (a.id === b.id) continue;
      push({ kind: 'spy', hostId: a.id, toId: b.id, x: a.x, y: a.y, z: a.z, ox: b.x, oy: b.y, oz: b.z, color: '#e3b341', label: 'SpyTag/SpyCatcher' });
    }
    scatterHosts(rand, particles, Math.round(clamp(modelState.cohesin, 0, 100) / 100 * pop * 1.4)).forEach((host) => {
      const tip = outward(host, 9 + rand() * 3);
      push({ kind: 'cohesin', hostId: host.id, x: tip.x, y: tip.y, z: tip.z, color: '#58a6ff', strain: host.strain, label: 'Cohesina' });
    });
    scatterHosts(rand, particles, Math.round(clamp(modelState.dockerin, 0, 100) / 100 * pop * 1.3)).forEach((host) => {
      const tip = outward(host, 12 + rand() * 3);
      push({ kind: 'dockerin', hostId: host.id, x: tip.x, y: tip.y, z: tip.z, color: '#a5d6ff', strain: host.strain, label: 'Dockerina' });
    });
    scatterHosts(rand, particles, Math.round(clamp(modelState.cbm, 0, 100) / 100 * pop * 1.1)).forEach((host) => {
      const tip = outward(host, 13 + rand() * 3);
      push({ kind: 'cbm', hostId: host.id, x: tip.x, y: tip.y, z: tip.z, color: '#f0883e', strain: host.strain, label: 'CBM' });
    });
    scatterHosts(rand, particles, Math.round(clamp(modelState.enzyme, 0, 100) / 100 * pop * 1.1)).forEach((host) => {
      const tip = outward(host, 16 + rand() * 4);
      push({ kind: 'enzyme', hostId: host.id, x: tip.x, y: tip.y, z: tip.z, color: '#3fb950', strain: host.strain, label: 'Enzima acoplada' });
    });
    const mutN = ecosystem?.transmutations || 0;
    for (let i = 0; i < mutN; i += 1) {
      const host = particles[Math.floor(rand() * particles.length)] || { x: 0, y: 0, z: 0 };
      const tip = outward(host, 20 + rand() * 12);
      push({ kind: 'transmutation', x: tip.x, y: tip.y, z: tip.z, hostId: host.id, color: '#f85149', label: 'Transmutación de envoltura' });
    }
    if (modelState.lockedLayer) {
      for (let i = 0; i < 8; i += 1) {
        const ang = (i / 8) * Math.PI * 2;
        push({
          kind: 'ghost',
          x: Math.cos(ang) * 88,
          y: Math.sin(ang) * 54,
          z: (i % 3) * 10 - 8,
          color: '#6e7681',
          locked: true,
          label: 'Comunidad nativa · no operable',
        });
      }
      push({ kind: 'lock', x: 0, y: -62, z: 0, color: '#e3b341', label: 'Suelo / killing fuera de Studio' });
    }
    return actors;
  }

  function describeModel(model = {}) {
    const eco = model.ecosystem || {};
    const actors = model.actors || [];
    const countKind = (kind) => actors.filter((item) => item.kind === kind || (kind === 'vhh' && item.kind === 'vhh-mut')).length;
    return {
      compactness: model.compactness || 0,
      islands: model.islands || 0,
      contacts: model.contactCount || (model.contacts || []).length,
      thickness: model.thickness || 0,
      clustered: model.clusteredCount || 0,
      free: model.freeCount || 0,
      segregation: model.segregation || 0,
      summary: model.summary || '',
      seed: model.seed || '',
      stick: Math.round((model.stick || 0) * 100),
      scaleBar: '20 µm (conceptual)',
      integration: eco.integration || 0,
      grade: eco.grade || 'stable',
      gradeLabel: eco.label || '',
      tone: eco.tone || '#58a6ff',
      transmutations: eco.transmutations || 0,
      displayFit: eco.displayFit || 0,
      dockFit: eco.dockFit || 0,
      enzymeFit: eco.enzymeFit || 0,
      intimins: countKind('intimin'),
      vhhs: countKind('vhh'),
      enzymes: countKind('enzyme'),
      phages: countKind('phage'),
      canvasMapped: Number(model.canvasIngest?.mapped) || 0,
      canvasNames: model.canvasIngest?.names || [],
      canvasKinds: model.canvasIngest?.kinds || [],
      canvasSummary: model.canvasIngest?.summary || '',
      advice: model.canvasIngest?.advice || [],
      phenotype: model.phenotype || model.canvasIngest?.phenotype || null,
      empty: !!model.empty,
    };
  }

  function renderFloor(view) {
    if (!view.showGrid) return '';
    const stroke = view.studio ? '#c5d0dc' : '#30363d';
    const lines = [];
    for (let i = -4; i <= 4; i += 1) {
      const a = projectPoint(i * 18, 48, -4 * 18, view);
      const b = projectPoint(i * 18, 48, 4 * 18, view);
      const c = projectPoint(-4 * 18, 48, i * 18, view);
      const d = projectPoint(4 * 18, 48, i * 18, view);
      lines.push(`<line x1="${a.sx.toFixed(1)}" y1="${a.sy.toFixed(1)}" x2="${b.sx.toFixed(1)}" y2="${b.sy.toFixed(1)}" stroke="${stroke}" stroke-width="0.7"/>`);
      lines.push(`<line x1="${c.sx.toFixed(1)}" y1="${c.sy.toFixed(1)}" x2="${d.sx.toFixed(1)}" y2="${d.sy.toFixed(1)}" stroke="${stroke}" stroke-width="0.7"/>`);
    }
    const disc = projectPoint(0, 48, 0, view);
    const floor = view.studio
      ? `<ellipse cx="${disc.sx.toFixed(1)}" cy="${disc.sy.toFixed(1)}" rx="${(88 * disc.scale).toFixed(1)}" ry="${(22 * disc.scale).toFixed(1)}" fill="#ffffff" fill-opacity="0.55" stroke="#d0d7de"/>`
      : '';
    return `<g class="chassis-model-grid" opacity="0.55">${floor}${lines.join('')}</g>`;
  }

  function renderAxes(view) {
    if (!view.showAxes) return '';
    const o = projectPoint(0, 0, 0, view);
    const x = projectPoint(70, 0, 0, view);
    const y = projectPoint(0, -70, 0, view);
    const z = projectPoint(0, 0, 70, view);
    return `<g class="chassis-model-axes">
      <line x1="${o.sx}" y1="${o.sy}" x2="${x.sx}" y2="${x.sy}" stroke="#f85149" stroke-width="1.4"/>
      <line x1="${o.sx}" y1="${o.sy}" x2="${y.sx}" y2="${y.sy}" stroke="#3fb950" stroke-width="1.4"/>
      <line x1="${o.sx}" y1="${o.sy}" x2="${z.sx}" y2="${z.sy}" stroke="#58a6ff" stroke-width="1.4"/>
    </g>`;
  }

  function renderHostShells(view, scaleId) {
    if (view.compact || scaleId !== 'cell') return '';
    const explode = clamp(view.explode, 0, 100) / 100;
    const shells = [
      { layer: 'nucleoid', rx: 18, ry: 11, fill: '#7d4e00', stroke: '#e3b341' },
      { layer: 'cytoplasm', rx: 36 + explode * 10, ry: 22 + explode * 6, fill: '#388bfd', stroke: '#58a6ff' },
      { layer: 'membrane', rx: 48 + explode * 18, ry: 28 + explode * 10, fill: '#2ea043', stroke: '#3fb950' },
    ];
    const center = projectPoint(0, 0, 0, view);
    return shells.map((shell) => {
      const opacity = layerOpacity(view, shell.layer, shell.layer === 'membrane' ? 0.16 : 0.22);
      if (opacity <= 0) return '';
      return `<g class="chassis-host-shell" data-chassis-hit="layer" data-layer="${shell.layer}">
        <ellipse cx="${center.sx.toFixed(1)}" cy="${center.sy.toFixed(1)}" rx="${(shell.rx * center.scale).toFixed(1)}" ry="${(shell.ry * center.scale).toFixed(1)}" fill="${shell.fill}" fill-opacity="${opacity.toFixed(2)}" stroke="${shell.stroke}" stroke-opacity="${Math.min(0.9, opacity + 0.35).toFixed(2)}" stroke-width="1.4"/>
      </g>`;
    }).join('');
  }

  function renderCallouts(callouts, view) {
    if (!view.studio || view.compact || view.showLabels === false || !callouts.length) return '';
    return callouts.slice(0, 8).map((item, index) => {
      const left = index % 2 === 0;
      const width = Math.min(132, Math.max(64, item.label.length * 6.4 + 16));
      const lx = left ? 14 : 506 - width;
      const ly = 28 + Math.floor(index / 2) * 34;
      const anchor = left ? lx + width : lx;
      return `<g class="chassis-callout">
        <line x1="${item.sx.toFixed(1)}" y1="${item.sy.toFixed(1)}" x2="${anchor}" y2="${ly}" stroke="${item.color}" stroke-opacity="0.55" stroke-width="1"/>
        <rect x="${lx}" y="${ly - 11}" width="${width}" height="18" rx="9" fill="#ffffff" fill-opacity="0.94" stroke="${item.color}" stroke-opacity="0.8"/>
        <text x="${lx + 8}" y="${ly + 2}" font-size="9" fill="#1f2328">${svgText(item.label)}</text>
      </g>`;
    }).join('');
  }

  function renderRodCell(p, view, t) {
    const anyCell = !layerHidden(view, 'consortium') || !layerHidden(view, 'cytoplasm') || !layerHidden(view, 'membrane') || !layerHidden(view, 'nucleoid');
    if (!anyCell) return '';
    const pulse = 1 + 0.08 * Math.sin(((t || 0) * 4.2) + p.id);
    const r = Math.max(3.2, (5.4 * p.scale + (p.clustered ? 1.1 : 0)) * pulse);
    const selected = Number(view.selectedId || 0) === Number(p.id);
    const cyto = layerOpacity(view, 'cytoplasm', clamp(0.42 + p.scale * 0.45, 0.32, 0.92));
    const mem = layerOpacity(view, 'membrane', 0.55);
    const nuc = layerOpacity(view, 'nucleoid', 0.8);
    const body = layerOpacity(view, 'consortium', 1);
    const hitOpacity = Math.max(cyto, mem * 0.35, body * 0.2, 0.08);
    if (view.compact) {
      return `<circle class="chassis-cell${selected ? ' chassis-cell-selected' : ''}" data-id="${p.id}" data-strain="${p.strain}" data-chassis-hit="cell" data-layer="consortium" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${r.toFixed(2)}" fill="${p.fill}" fill-opacity="${Math.max(cyto, 0.28).toFixed(2)}" stroke="${selected ? '#ffffff' : p.fill}" stroke-width="${selected ? 2.2 : 1}" stroke-opacity="0.95"/>`;
    }
    const rx = r * (1.72 + Math.abs(Math.cos(((Number(view.yaw) || 0) * Math.PI) / 180)) * 0.28);
    const ry = r * 0.72;
    return `<g class="chassis-bact${selected ? ' chassis-cell-selected' : ''}" data-id="${p.id}" data-strain="${p.strain}" data-chassis-hit="cell" data-layer="consortium">
      ${mem > 0.02 ? `<ellipse cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" rx="${(rx * 1.18).toFixed(2)}" ry="${(ry * 1.28).toFixed(2)}" fill="${p.fill}" fill-opacity="${(mem * 0.18).toFixed(2)}" stroke="${p.fill}" stroke-opacity="${mem.toFixed(2)}" stroke-width="1.15"/>` : ''}
      ${cyto > 0.02 ? `<ellipse cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${p.fill}" fill-opacity="${cyto.toFixed(2)}" stroke="${p.fill}" stroke-width="0.6" stroke-opacity="0.35"/>` : ''}
      <circle class="chassis-cell${selected ? ' chassis-cell-selected' : ''}" data-id="${p.id}" data-strain="${p.strain}" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${r.toFixed(2)}" fill="${p.fill}" fill-opacity="${hitOpacity.toFixed(2)}" stroke="${selected ? (view.studio ? '#111827' : '#ffffff') : p.fill}" stroke-width="${selected ? 2.1 : 0.9}" stroke-opacity="${Math.max(0.45, body).toFixed(2)}"/>
      ${nuc > 0.02 ? `<ellipse cx="${(p.sx - r * 0.15).toFixed(1)}" cy="${p.sy.toFixed(1)}" rx="${(r * 0.42).toFixed(2)}" ry="${(r * 0.28).toFixed(2)}" fill="${view.studio ? '#7d4e00' : '#e3b341'}" fill-opacity="${nuc.toFixed(2)}"/>` : ''}
      <ellipse cx="${(p.sx - r * 0.38).toFixed(1)}" cy="${(p.sy - r * 0.28).toFixed(1)}" rx="${(r * 0.42).toFixed(2)}" ry="${(r * 0.18).toFixed(2)}" fill="#ffffff" fill-opacity="${view.studio ? 0.38 : 0.18}"/>
    </g>`;
  }

  function convexHull(points) {
    const pts = [...points].sort((a, b) => a.sx - b.sx || a.sy - b.sy);
    if (pts.length < 3) return pts;
    const cross = (o, a, b) => (a.sx - o.sx) * (b.sy - o.sy) - (a.sy - o.sy) * (b.sx - o.sx);
    const lower = [];
    pts.forEach((p) => {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
      lower.push(p);
    });
    const upper = [];
    for (let i = pts.length - 1; i >= 0; i -= 1) {
      const p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
      upper.push(p);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  function renderModelSvg(model = {}, viewInput = {}) {
    const view = { ...getModelView({ model: viewInput }), ...viewInput };
    view.selectedId = Number(model.selectedId || view.selectedId || 0);
    view.hiddenLayers = view.hiddenLayers || model.hiddenLayers || [];
    view.focusLayer = view.focusLayer || model.focusLayer || 'all';
    const all = model.particles || [];
    const zCut = -80 + (clamp(view.slice, 0, 100) / 100) * 160;
    const visible = all.filter((particle) => {
      if (view.isolate && view.isolate !== 'all' && particle.strain !== view.isolate) return false;
      return particle.z <= zCut + 8;
    });
    const projected = visible.map((particle) => {
      const p = projectPoint(particle.x, particle.y, particle.z, view);
      return { ...particle, ...p, fill: particleColor(particle, view.colorMode, model.compactness || 0) };
    }).sort((a, b) => a.depth - b.depth);
    const byId = new Map(projected.map((item) => [item.id, item]));
    const contactOpacity = layerOpacity(view, 'contacts', 0.55);
    const contactLines = view.showContacts !== false && contactOpacity > 0.02
      ? (model.contacts || []).map((edge) => {
        const from = byId.get(edge.from);
        const to = byId.get(edge.to);
        if (!from || !to) return '';
        const grade = model.ecosystem?.grade;
        const stroke = edge.quality === 'ok' && grade === 'perfect'
          ? '#3fb950'
          : edge.quality === 'ok'
            ? '#58a6ff'
            : grade === 'transmutation'
              ? '#f85149'
              : '#f0883e';
        const dash = edge.quality === 'weak' ? '3 3' : 'none';
        return `<line class="chassis-link chassis-link-${edge.quality || 'ok'}" x1="${from.sx.toFixed(1)}" y1="${from.sy.toFixed(1)}" x2="${to.sx.toFixed(1)}" y2="${to.sy.toFixed(1)}" stroke="${stroke}" stroke-opacity="${contactOpacity.toFixed(2)}" stroke-width="${edge.quality === 'ok' ? 1.35 : 0.9}" stroke-dasharray="${dash}"/>`;
      }).join('')
      : '';
    const hullPts = view.showHull ? convexHull(projected.filter((item) => item.clustered)) : [];
    const hull = hullPts.length >= 3
      ? `<polygon points="${hullPts.map((p) => `${p.sx.toFixed(1)},${p.sy.toFixed(1)}`).join(' ')}" fill="rgba(63,185,80,0.07)" stroke="#3fb950" stroke-opacity="0.45" stroke-width="1"/>`
      : '';
    const dots = projected.map((p) => renderRodCell(p, view, model.t || 0)).join('');
    const sliceLine = view.slice < 100
      ? (() => {
        const a = projectPoint(-70, -50, zCut, view);
        const b = projectPoint(70, -50, zCut, view);
        const c = projectPoint(70, 50, zCut, view);
        const d = projectPoint(-70, 50, zCut, view);
        return `<polygon points="${a.sx},${a.sy} ${b.sx},${b.sy} ${c.sx},${c.sy} ${d.sx},${d.sy}" fill="rgba(88,166,255,0.08)" stroke="#58a6ff" stroke-opacity="0.4"/>`;
      })()
      : '';
    const actorPack = renderActors(model.actors || [], view, zCut, view.isolate);
    const callouts = [];
    const pushCallout = (layer, sx, sy, label, color) => {
      if (layerHidden(view, layer) || layerDim(view, layer)) return;
      if (callouts.some((item) => item.label === label)) return;
      callouts.push({ layer, sx, sy, label, color });
    };
    projected.forEach((item) => {
      if (item.strain && !callouts.some((row) => row.label === item.label)) {
        pushCallout('consortium', item.sx, item.sy, item.label || item.strain, item.fill);
      }
    });
    (actorPack.callouts || []).forEach((item) => pushCallout(item.layer, item.sx, item.sy, item.label, item.color));
    const uid = `cs${String(model.seed || 'live').replace(/[^a-z0-9]/gi, '').slice(0, 8)}${view.studio ? 's' : 'm'}`;
    const caption = model.ecosystem?.label
      ? `${model.ecosystem.label} · ${model.ecosystem.integration || 0}% integración`
      : '20 µm conceptual · arrastra para orbitar';
    const bg = view.studio ? '#e7eef5' : '#0d1117';
    const glow0 = view.studio ? '#ffffff' : '#1f6feb';
    const glow1 = view.studio ? '#e7eef5' : '#0d1117';
    const captionFill = view.studio ? '#57606a' : (model.ecosystem?.tone || '#8b949e');
    return `<svg class="chassis-model-svg${view.studio ? ' chassis-model-svg-studio' : ''}${view.compact ? ' chassis-model-svg-compact' : ''}" viewBox="0 0 520 340" role="img" aria-label="Atlas bacteriano 3D de Chassis Studio">
      <defs>
        <radialGradient id="${uid}Glow" cx="50%" cy="42%" r="62%">
          <stop offset="0%" stop-color="${glow0}" stop-opacity="${view.studio ? 0.9 : 0.18}"/>
          <stop offset="100%" stop-color="${glow1}" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="520" height="340" fill="${bg}"/>
      <rect width="520" height="340" fill="url(#${uid}Glow)"/>
      ${renderFloor(view)}
      ${renderAxes(view)}
      ${renderHostShells(view, model.scaleId)}
      ${hull}
      <g class="chassis-model-contacts">${contactLines}</g>
      ${sliceLine}
      <g class="chassis-model-cells">${dots}</g>
      <g class="chassis-model-actors">${actorPack.markup}</g>
      ${renderCallouts(callouts, view)}
      <text x="16" y="324" fill="${captionFill}" font-size="10">${svgText(caption)}</text>
    </svg>`;
  }

  function renderActors(actors, view, zCut, isolate) {
    const callouts = [];
    const markup = actors.map((actor) => {
      const layer = actorLayerId(actor.kind);
      const opacity = layerOpacity(view, layer, 1);
      if (opacity <= 0.02) return '';
      if (isolate && isolate !== 'all' && actor.strain && actor.strain !== isolate) return '';
      if (actor.kind !== 'sheet' && actor.kind !== 'skin' && actor.kind !== 'lock' && actor.z > zCut + 12) return '';
      const p = projectPoint(actor.x, actor.y, actor.z, view);
      const s = Math.max(2.4, 4.6 * p.scale);
      if (actor.label && callouts.length < 12) {
        callouts.push({ layer, sx: p.sx, sy: p.sy, label: actor.label, color: actor.color || '#58a6ff' });
      }
      const hit = `data-chassis-hit="actor" data-id="${actor.hostId || ''}" data-layer="${layer}"`;
      const wrap = (inner) => `<g class="chassis-actor chassis-actor-${actor.kind}" ${hit} opacity="${opacity.toFixed(2)}">${inner}</g>`;
      if (actor.kind === 'intimin' || actor.kind === 'vhh' || actor.kind === 'vhh-mut') {
        const o = projectPoint(actor.ox, actor.oy, actor.oz, view);
        const tip = actor.kind === 'intimin'
          ? `<polygon points="${p.sx},${(p.sy - s).toFixed(1)} ${(p.sx + s).toFixed(1)},${(p.sy + s * 0.7).toFixed(1)} ${(p.sx - s).toFixed(1)},${(p.sy + s * 0.7).toFixed(1)}" fill="${actor.color}" fill-opacity="0.9"/>`
          : `<path d="M ${p.sx.toFixed(1)} ${p.sy.toFixed(1)} l ${(-s).toFixed(1)} ${(-s * 1.4).toFixed(1)} m 0 0 l ${(s * 2).toFixed(1)} 0" stroke="${actor.color}" stroke-width="1.4" fill="none"/>`;
        return wrap(`<line x1="${o.sx.toFixed(1)}" y1="${o.sy.toFixed(1)}" x2="${p.sx.toFixed(1)}" y2="${p.sy.toFixed(1)}" stroke="${actor.color}" stroke-width="1.1"/><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${(s * 0.55).toFixed(1)}" fill="${actor.color}"/>${tip}`);
      }
      if (actor.kind === 'spy') {
        const o = projectPoint(actor.ox, actor.oy, actor.oz, view);
        return wrap(`<line class="chassis-actor-spy" x1="${p.sx.toFixed(1)}" y1="${p.sy.toFixed(1)}" x2="${o.sx.toFixed(1)}" y2="${o.sy.toFixed(1)}" stroke="${actor.color}" stroke-width="2" stroke-opacity="0.7"/>`);
      }
      if (actor.kind === 'sheet' || actor.kind === 'skin') {
        const size = actor.size || 36;
        const a = projectPoint(actor.x - size, actor.y, actor.z - size, view);
        const b = projectPoint(actor.x + size, actor.y, actor.z - size, view);
        const c = projectPoint(actor.x + size, actor.y, actor.z + size, view);
        const d = projectPoint(actor.x - size, actor.y, actor.z + size, view);
        return wrap(`<polygon class="chassis-actor-${actor.kind}" points="${a.sx},${a.sy} ${b.sx},${b.sy} ${c.sx},${c.sy} ${d.sx},${d.sy}" fill="${actor.color}" fill-opacity="${actor.kind === 'skin' ? 0.08 : 0.16}" stroke="${actor.color}" stroke-opacity="0.55"/>`);
      }
      if (actor.kind === 'cohesin') {
        return wrap(`<rect class="chassis-actor-cohesin" x="${(p.sx - s).toFixed(1)}" y="${(p.sy - s).toFixed(1)}" width="${(s * 2).toFixed(1)}" height="${(s * 2).toFixed(1)}" fill="${actor.color}" fill-opacity="0.85" rx="1"/>`);
      }
      if (actor.kind === 'dockerin') {
        return wrap(`<polygon class="chassis-actor-dockerin" points="${p.sx},${(p.sy - s).toFixed(1)} ${(p.sx + s).toFixed(1)},${p.sy} ${p.sx},${(p.sy + s).toFixed(1)} ${(p.sx - s).toFixed(1)},${p.sy}" fill="${actor.color}"/>`);
      }
      if (actor.kind === 'cbm') {
        return wrap(`<ellipse class="chassis-actor-cbm" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" rx="${(s * 1.4).toFixed(1)}" ry="${s.toFixed(1)}" fill="${actor.color}" fill-opacity="0.85"/>`);
      }
      if (actor.kind === 'enzyme') {
        return wrap(`<g class="chassis-actor-enzyme"><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${(s * 1.6).toFixed(1)}" fill="none" stroke="${actor.color}" stroke-width="1.2"/><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${s.toFixed(1)}" fill="${actor.color}"/></g>`);
      }
      if (actor.kind === 'phage') {
        return wrap(`<polygon class="chassis-actor-phage" points="${p.sx},${(p.sy - s).toFixed(1)} ${(p.sx + s * 0.9).toFixed(1)},${(p.sy - s * 0.3).toFixed(1)} ${(p.sx + s * 0.9).toFixed(1)},${(p.sy + s * 0.6).toFixed(1)} ${p.sx},${(p.sy + s).toFixed(1)} ${(p.sx - s * 0.9).toFixed(1)},${(p.sy + s * 0.6).toFixed(1)} ${(p.sx - s * 0.9).toFixed(1)},${(p.sy - s * 0.3).toFixed(1)}" fill="${actor.color}" fill-opacity="0.8"/>`);
      }
      if (actor.kind === 'transmutation') {
        return wrap(`<g class="chassis-actor-transmutation"><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${(s * 1.8).toFixed(1)}" fill="${actor.color}" fill-opacity="0.18"/><circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${s.toFixed(1)}" fill="${actor.color}"/></g>`);
      }
      if (actor.kind === 'ghost') {
        return wrap(`<circle class="chassis-actor-ghost" cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${(s * 1.5).toFixed(1)}" fill="none" stroke="${actor.color}" stroke-dasharray="3 3" stroke-width="1.1"/>`);
      }
      if (actor.kind === 'lock') {
        return wrap(`<text class="chassis-actor-lock" x="${p.sx.toFixed(1)}" y="${p.sy.toFixed(1)}" fill="${actor.color}" font-size="11" text-anchor="middle">bloqueo · no operable</text>`);
      }
      return wrap(`<circle cx="${p.sx.toFixed(1)}" cy="${p.sy.toFixed(1)}" r="${s.toFixed(1)}" fill="${actor.color}"/>`);
    }).join('');
    return { markup, callouts };
  }

  function nextParticleId(particles = []) {
    return particles.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
  }

  function nextActorId(actors = []) {
    return actors.reduce((max, item) => Math.max(max, Number(item.id) || 0), 1000) + 1;
  }

  function hostById(particles, id) {
    return (particles || []).find((item) => Number(item.id) === Number(id)) || null;
  }

  function tickEcosystem(model = {}, dt = 0.016, params = {}) {
    const p = mergeModelState(params.model || params);
    const t = (Number(model.t) || 0) + dt;
    model.t = t;
    const stick = p.stick >= 0 ? p.stick / 100 : Number(model.stick) || 0.7;
    const shear = (p.shear || 0) / 100;
    const org = (p.organization || 50) / 100;
    const particles = model.particles || [];
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let clusteredN = 0;
    particles.forEach((item) => {
      if (!item.clustered) return;
      cx += item.x;
      cy += item.y;
      cz += item.z;
      clusteredN += 1;
    });
    if (clusteredN) {
      cx /= clusteredN;
      cy /= clusteredN;
      cz /= clusteredN;
    }
    particles.forEach((item, index) => {
      if (item.pinned) return;
      const brownX = Math.sin(t * 2.3 + index * 1.7) * (1.1 + (1 - stick) * 2.4);
      const brownY = Math.cos(t * 1.9 + index * 2.1) * (0.9 + (1 - stick) * 2.2);
      const brownZ = Math.sin(t * 1.5 + index * 0.8) * 0.85;
      let ax = brownX;
      let ay = brownY;
      let az = brownZ;
      if (item.clustered && clusteredN) {
        ax += (cx - item.x) * (0.035 + stick * 0.05) * org;
        ay += (cy - item.y) * (0.035 + stick * 0.05) * org;
        az += (cz - item.z) * (0.03 + stick * 0.04) * org;
      } else {
        ax += shear * 2.4;
        ay += Math.sin(t + index) * shear;
      }
      item.vx = (item.vx || 0) * 0.84 + ax;
      item.vy = (item.vy || 0) * 0.84 + ay;
      item.vz = (item.vz || 0) * 0.84 + az;
      item.x += item.vx * dt * 20;
      item.y += item.vy * dt * 20;
      item.z += item.vz * dt * 20;
    });
    const byId = new Map(particles.map((item) => [Number(item.id), item]));
    (model.actors || []).forEach((actor, index) => {
      const host = actor.hostId != null ? byId.get(Number(actor.hostId)) : null;
      if (host && (actor.kind === 'intimin' || actor.kind === 'vhh' || actor.kind === 'vhh-mut' || actor.kind === 'cohesin' || actor.kind === 'dockerin' || actor.kind === 'cbm' || actor.kind === 'enzyme' || actor.kind === 'cargo')) {
        const dist = actor.kind === 'enzyme' ? 17 : actor.kind === 'vhh' || actor.kind === 'vhh-mut' ? 15 : 11;
        const wave = 1 + 0.12 * Math.sin(t * 5 + index);
        const tip = outward(host, dist * wave);
        actor.ox = host.x;
        actor.oy = host.y;
        actor.oz = host.z;
        actor.x = tip.x;
        actor.y = tip.y;
        actor.z = tip.z;
        return;
      }
      if (actor.kind === 'phage') {
        actor.x += Math.sin(t * 3.1 + index) * 0.45;
        actor.y += Math.cos(t * 2.6 + index) * 0.38;
        actor.z += Math.sin(t * 1.8 + index) * 0.28;
      } else if (actor.kind === 'transmutation') {
        actor.x += Math.sin(t * 7 + index) * 0.62;
        actor.y += Math.cos(t * 5.5 + index) * 0.4;
      } else if (actor.kind === 'spy' && actor.hostId != null) {
        const a = byId.get(Number(actor.hostId));
        const b = byId.get(Number(actor.toId));
        if (a) { actor.x = a.x; actor.y = a.y; actor.z = a.z; }
        if (b) { actor.ox = b.x; actor.oy = b.y; actor.oz = b.z; }
      }
    });
    if (Math.floor(t * 6) !== Math.floor((t - dt) * 6)) {
      model.contacts = collectContacts(particles);
      model.contactCount = model.contacts.length;
      model.ecosystem = scoreEcosystem(p, particles, model.contacts);
      model.clusteredCount = particles.filter((item) => item.clustered).length;
      model.freeCount = particles.length - model.clusteredCount;
    }
    return model;
  }

  const SURFACE_KINDS = new Set(['intimin', 'vhh', 'vhh-mut', 'spy', 'cohesin', 'dockerin', 'cbm', 'enzyme']);
  const CASSETTE_KINDS = new Set(['promoter', 'rbs', 'terminator', 'origin', 'operator', 'marker', 'sgrna', 'reporter', 'cargo', 'linker']);

  function snapshotCanvasCircuit(parts = [], connections = []) {
    return {
      parts: (Array.isArray(parts) ? parts : []).map((part) => ({
        id: part.id,
        name: part.name,
        type: part.type,
        x: part.x,
        y: part.y,
        desc: part.desc,
        description: part.description,
        trace: JSON.parse(JSON.stringify(part.trace || {})),
        properties: JSON.parse(JSON.stringify(part.properties || {})),
      })),
      connections: (Array.isArray(connections) ? connections : []).map((item) => ({
        ...item,
        from: item.from,
        to: item.to,
        type: item.type,
      })),
    };
  }

  function mapCircuitPartKind(part = {}) {
    const name = String(part.name || part.properties?.product || part.properties?.label || '').toLowerCase();
    const rawType = String(part.type || '').toLowerCase().replace(/[\s-]+/g, '_');
    const aliases = {
      inducible_promoter: 'promoter', repressor_operator: 'operator', toehold_switch: 'riboswitch',
      ribozyme_insulator: 'ribozyme', strong_rbs: 'rbs', kozak_sequence: 'rbs', utr_spacer: 'spacer',
      flex_linker: 'linker', effector_cds: 'cds', luciferase_reporter: 'reporter', pathway_enzyme: 'enzyme',
      secretion_signal: 'signal_peptide', double_terminator: 'terminator', concentric_origin: 'origin',
      shield_marker: 'selection_marker', fence_insulator: 'insulator',
    };
    const type = aliases[rawType] || rawType;
    if (['insulator', 'spacer', 'scar', 'ribozyme', 'degron', 'aptamer', 'enhancer', 'riboswitch', 'operator', 'origin', 'selection_marker', 'promoter', 'rbs', 'terminator', 'linker', 'sgrna'].includes(type)) {
      return type === 'selection_marker' ? 'marker' : type;
    }
    const blob = `${name} ${type} ${String(part.properties?.role || '')} ${String(part.desc || '')}`.toLowerCase();
    if (/intimin/.test(blob) || (type === 'signal_peptide' && /om|outer/.test(blob))) return 'intimin';
    if (/vhh|nanocuerp|nanobody/.test(blob) || (/\bdisplay\b/.test(blob) && !/reporter|gfp|rfp/.test(blob))) return 'vhh';
    if (/spy\s*tag|spytag|spy\s*catch|spycatcher|\bspy\b/.test(blob)) return 'spy';
    if (/cohesin/.test(blob)) return 'cohesin';
    if (/dockerin/.test(blob)) return 'dockerin';
    if (/\bcbm\b|carbohydrate.binding/.test(blob)) return 'cbm';
    if (/antigen|fibrinog/.test(blob)) return 'cargo';
    if (type === 'reporter' || /gfp|rfp|yfp|bfp|cfp|mcherry|mscarlet|luciferase|reporter/.test(blob)) return 'reporter';
    if (type === 'enzyme' || /enzim|hydrolase|oxidase|laccas|catalase/.test(blob)) return 'enzyme';
    if (type === 'promoter' || type === 'enhancer' || /promoter/.test(blob)) return 'promoter';
    if (type === 'rbs' || /ribosome|kozak|rbs/.test(blob)) return 'rbs';
    if (type === 'terminator' || /terminator/.test(blob)) return 'terminator';
    if (type === 'origin' || /replicon|\bori\b|origin/.test(blob)) return 'origin';
    if (type === 'operator' || type === 'riboswitch' || /operator/.test(blob)) return 'operator';
    if (type === 'selection_marker' || /resist|marker|ampr|kanr|cmr/.test(blob)) return 'marker';
    if (type === 'sgrna' || /sgrna|crispr|cas9|grna/.test(blob)) return 'sgrna';
    if (type === 'phage' || /phage|m13/.test(blob)) return 'phage';
    if (type === 'linker') return 'linker';
    if (type === 'signal_peptide') return 'signal_peptide';
    if (type === 'cds') return 'cargo';
    return 'unknown';
  }

  function inferChassisFromParts(parts = [], fallback = 'putida-kt2440') {
    const blob = (parts || []).map((part) => [
      part.name, part.properties?.chassisId, part.properties?.host, part.properties?.organism,
    ].filter(Boolean).join(' ')).join(' ').toLowerCase();
    if (/e\.?\s*coli|k-?12|ecoli|mg1655/.test(blob)) return 'ecolik12';
    if (/naked|desnud/.test(blob)) return 'putida-naked';
    if (/consorcio|consortium/.test(blob)) return 'consortium-mix';
    if (/putida|kt2440/.test(blob)) return 'putida-kt2440';
    return fallback || '';
  }

  function reporterColor(name = '') {
    const n = String(name).toLowerCase();
    if (/rfp|mcherry|mscarlet/.test(n)) return '#f85149';
    if (/yfp/.test(n)) return '#e3b341';
    if (/bfp|cfp/.test(n)) return '#58a6ff';
    return '#3fb950';
  }

  function diagnoseCanvasCircuit(mapped = []) {
    const issues = [];
    const push = (severity, code, title, detail) => issues.push({ severity, code, title, detail });
    if (!mapped.length) {
      push('error', 'empty', 'No hay circuito', 'Coloca partes en el canvas y pulsa 3D. El atlas no inventa una bacteria de ejemplo.');
      return { ok: false, errors: 1, warnings: 0, issues, tus: [] };
    }
    const codingKinds = new Set(['cargo', 'reporter', 'enzyme', 'intimin', 'vhh', 'spy', 'cohesin', 'dockerin', 'cbm']);
    const tus = [];
    let tu = { promoter: null, rbs: null, coding: [], terminator: null };
    const flush = () => {
      if (tu.promoter || tu.coding.length || tu.rbs || tu.terminator) tus.push(tu);
      tu = { promoter: null, rbs: null, coding: [], terminator: null };
    };
    mapped.forEach((item) => {
      if (item.kind === 'promoter') {
        flush();
        tu.promoter = item;
      } else if (item.kind === 'rbs') {
        tu.rbs = item;
      } else if (codingKinds.has(item.kind)) {
        tu.coding.push(item);
      } else if (item.kind === 'terminator') {
        tu.terminator = item;
        flush();
      }
    });
    flush();
    const hasPromoter = mapped.some((item) => item.kind === 'promoter');
    const coding = mapped.filter((item) => codingKinds.has(item.kind));
    if (!hasPromoter && coding.length) {
      push('error', 'no-promoter', 'No se transcribe', `${coding.map((item) => item.name).join(', ')} no tienen promotor. Sin transcripción esa proteína no aparece en la célula.`);
    }
    if (hasPromoter && !coding.length) {
      push('error', 'orphan-promoter', 'Promotor sin carga', 'Hay un promotor y no hay CDS, reporter ni enzima que expresar.');
    }
    tus.forEach((unit, index) => {
      const label = unit.promoter?.name || `unidad ${index + 1}`;
      if (unit.promoter && !unit.coding.length) {
        push('warning', 'empty-tu', `Promotor huérfano (${label})`, 'Ese promotor no tiene un gen a continuación.');
      }
      if (unit.coding.length && !unit.rbs) {
        push('warning', 'no-rbs', `Sin RBS (${unit.coding[0].name})`, 'Sin sitio de unión ribosómica la traducción suele ser nula o muy débil.');
      }
      if (unit.coding.length && !unit.terminator && hasPromoter) {
        push('warning', 'no-terminator', `Sin terminador (${label})`, 'La transcripción puede leerse a través y cargar el resto del cassette.');
      }
      if (unit.rbs && !unit.coding.length) {
        push('warning', 'orphan-rbs', `RBS suelto (${unit.rbs.name})`, 'Un RBS sin CDS no produce proteína.');
      }
    });
    if (mapped.some((item) => item.kind === 'vhh') && !mapped.some((item) => item.kind === 'intimin')) {
      push('warning', 'vhh-no-anchor', 'VHH sin ancla OM', 'El nanocuerpo no tiene intimina ni péptido de secreción. En una Gram-negativa no llega a superficie.');
    }
    const spyParts = mapped.filter((item) => item.kind === 'spy');
    if (spyParts.length === 1) {
      push('warning', 'spy-half', 'Spy incompleto', 'SpyTag y SpyCatcher van en pareja. Con uno solo no hay cierre isopéptido.');
    }
    mapped.forEach((item) => {
      if (item.kind === 'promoter' && /ef1a|pcmv|p35s|polh|_mam|tef1/i.test(item.name)) {
        push('warning', 'euk-promoter', `Promotor eucariota (${item.name})`, 'En una bacteria ese promotor no arranca. Usa uno procariota (pTac, pLac, pBAD, T7…).');
      }
      if (item.kind === 'promoter' && /\bt7\b/i.test(item.name) && !mapped.some((part) => /t7.?pol|t7.?rna/i.test(part.name))) {
        push('warning', 't7-no-polymerase', 'T7 sin polimerasa', 'pT7 no transcribe si el huésped no expresa T7 RNAP.');
      }
    });
    if (mapped.some((item) => item.kind === 'sgrna') && !mapped.some((item) => /cas9|dcas|cas12/i.test(item.name))) {
      push('warning', 'guide-no-cas', 'sgRNA sin Cas', 'La guía no hace nada sin la nucleasa o el dCas correspondiente.');
    }
    const errors = issues.filter((item) => item.severity === 'error').length;
    const warnings = issues.filter((item) => item.severity === 'warning').length;
    if (!errors && !warnings) {
      push('info', 'ok', 'Cassette coherente', 'La arquitectura (promotor → RBS → carga → terminador) cierra. El 3D muestra el fenotipo, no el dibujo del canvas.');
    }
    return { ok: errors === 0, errors, warnings, issues, tus };
  }

  function composePhenotype(mapped = [], diagnosis = {}, options = {}) {
    const has = (kind) => mapped.some((item) => item.kind === kind);
    const reporters = mapped.filter((item) => item.kind === 'reporter');
    const display = has('intimin') || has('vhh');
    const enzyme = has('enzyme') || has('cohesin') || has('dockerin') || has('cbm');
    const biofilm = has('spy') || mapped.some((item) => /antigen|fibrinog/i.test(item.name));
    let intent = 'incomplete';
    if (display) intent = 'surface-display';
    else if (biofilm) intent = 'biofilm-adhesion';
    else if (enzyme) intent = 'secreted-enzyme';
    else if (has('sgrna')) intent = 'crispr';
    else if (has('phage')) intent = 'phage';
    else if (reporters.length) intent = 'expression-reporter';
    else if (has('cargo')) intent = 'expression-cargo';
    const errors = Number(diagnosis.errors) || 0;
    const warnings = Number(diagnosis.warnings) || 0;
    const strength = errors ? 0.22 : warnings ? 0.55 : 1;
    const glow = reporters.length
      ? { color: reporterColor(reporters[0].name), label: reporters[0].name, strength: strength * (has('promoter') ? 1 : 0.25) }
      : null;
    const titles = {
      'expression-reporter': glow ? `Célula que expresa ${glow.label}` : 'Expresión de reporter',
      'surface-display': 'Célula con display de superficie',
      'biofilm-adhesion': 'Agregado adhesivo',
      'secreted-enzyme': 'Huésped con enzima acoplada',
      crispr: 'Huésped con guía CRISPR (conceptual)',
      phage: 'Biblioteca de fagos (conceptual)',
      'expression-cargo': 'Célula expresando la carga del cassette',
      incomplete: 'Constructo incompleto',
    };
    return {
      intent,
      title: options.title || titles[intent],
      strength,
      glow,
      hostNeeded: mapped.length > 0,
      display: { intimin: has('intimin'), vhh: has('vhh') },
      enzyme,
      biofilm,
      phage: has('phage'),
    };
  }

  function interpretCanvasCircuit(parts = [], connections = [], options = {}) {
    const list = Array.isArray(parts)
      ? [...parts].sort((a, b) => (Number(a.x) || 0) - (Number(b.x) || 0) || (Number(a.y) || 0) - (Number(b.y) || 0))
      : [];
    const mapped = list.map((part, index) => ({
      index,
      id: part.id,
      name: String(part.name || part.type || `parte-${index + 1}`),
      type: String(part.type || ''),
      kind: mapCircuitPartKind(part),
      properties: JSON.parse(JSON.stringify(part.properties || {})),
      description: String(part.desc || part.description || ''),
      trace: JSON.parse(JSON.stringify(part.trace || {})),
    }));
    const kinds = mapped.map((item) => item.kind);
    const countOf = (kind) => kinds.filter((item) => item === kind).length;
    const has = (kind) => countOf(kind) > 0;
    const modules = [];
    if (has('intimin')) modules.push('intimin');
    if (has('vhh')) modules.push('vhh');
    if (has('cohesin')) modules.push('cohesin');
    if (has('dockerin')) modules.push('dockerin');
    if (has('cbm')) modules.push('cbm');
    if (has('spy')) {
      modules.push('spy-tag');
      modules.push('spy-catcher');
    }
    if (mapped.some((item) => /antigen|fibrinog/i.test(item.name))) modules.push('antigen');
    const signature = stableHash(JSON.stringify({ mapped, connections: snapshotCanvasCircuit([], connections).connections }));
    const diagnosis = diagnoseCanvasCircuit(mapped);
    const phenotype = composePhenotype(mapped, diagnosis, options);
    const surface = phenotype.intent === 'surface-display' || phenotype.intent === 'biofilm-adhesion' || phenotype.intent === 'secreted-enzyme';
    const scaleId = phenotype.intent === 'biofilm-adhesion' ? 'biofilm' : 'cell';
    const level = (kind, base = 10) => (has(kind) ? Math.min(96, base + countOf(kind) * 22) : 0);
    const names = mapped.map((item) => item.name);
    const headlineIssue = diagnosis.issues.find((item) => item.severity === 'error') || diagnosis.issues.find((item) => item.severity === 'warning');
    const summary = !mapped.length
      ? 'No hay partes en el canvas.'
      : `${phenotype.title}. ${headlineIssue ? headlineIssue.title + ': ' + headlineIssue.detail : diagnosis.issues.find((item) => item.code === 'ok')?.detail || 'Fenotipo construido a partir del circuito.'}`;
    const title = String(options.title || phenotype.title || names.slice(0, 3).join(' · ') || 'Circuito del canvas');
    return {
      mapped,
      kinds,
      modules,
      signature,
      title,
      summary,
      names,
      diagnosis,
      phenotype,
      chassisId: inferChassisFromParts(list, '') || options.chassisId || (surface ? 'putida-kt2440' : 'ecolik12'),
      scaleId,
      adhesionId: has('spy') && has('vhh')
        ? 'hybrid-skin'
        : has('spy')
          ? 'spy-covalent'
          : (has('vhh') || has('intimin') ? 'vhh-noncovalent' : 'vhh-noncovalent'),
      model: {
        intimin: level('intimin', 42),
        vhh: level('vhh', 42),
        cohesin: level('cohesin', 36),
        dockerin: level('dockerin', 36),
        cbm: level('cbm', 32),
        enzyme: level('enzyme', 40),
        spyBlend: has('spy') ? Math.min(92, 50 + countOf('spy') * 16) : 0,
        fibrinogen: modules.includes('antigen') ? 72 : 0,
        phage: has('phage') ? 44 : 0,
        skinLayers: scaleId === 'biofilm' ? 2 : 0,
        count: scaleId === 'cell' ? 1 : scaleId === 'consortium' ? 72 : 48,
        heroOnly: scaleId === 'cell',
        emptyStudio: false,
        seedSalt: parseInt(signature, 36) % 9000,
        zoom: 148,
        explode: 0,
        openedLayer: phenotypeOpenLayer(phenotype.intent) || 'cytoplasm',
        focusLayer: phenotypeOpenLayer(phenotype.intent) || 'cytoplasm',
        anatomyEdits: {
          envelopeSplit: phenotype.intent === 'surface-display' || phenotype.intent === 'secreted-enzyme',
          omThickness: phenotype.intent === 'surface-display' ? 2 : 0,
          showLps: phenotype.intent === 'surface-display',
          porins: phenotype.intent === 'surface-display' ? 6 : 0,
          showRibosomes: phenotype.intent === 'expression-reporter',
          showPlasmid: true,
        },
        animate: false,
        playing: false,
        paused: true,
        atlasV: 5,
        lockedLayer: false,
        diversity: surface ? 18 : 0,
      },
      surface,
    };
  }

  function applyCanvasCircuit(input = {}, parts = [], connections = [], options = {}) {
    const keepHost = input.programId === 'canvas-circuit' || options.chassisId;
    const reading = interpretCanvasCircuit(parts, connections, {
      title: options.title,
      chassisId: options.chassisId || (keepHost ? input.chassisId : ''),
    });
    const model = mergeModelState({
      intimin: 0,
      vhh: 0,
      cohesin: 0,
      dockerin: 0,
      cbm: 0,
      enzyme: 0,
      spyBlend: 0,
      fibrinogen: 0,
      phage: 0,
      diversity: 0,
      skinLayers: 0,
      ...reading.model,
      phenotype: reading.phenotype,
      yaw: Number.isFinite(Number(input.model?.yaw)) ? Number(input.model.yaw) : 42,
      pitch: Number.isFinite(Number(input.model?.pitch)) ? Number(input.model.pitch) : 18,
      emptyStudio: false,
      openedLayer: reading.model.openedLayer,
      focusLayer: reading.model.focusLayer,
      anatomyEdits: reading.model.anatomyEdits,
    });
    const state = {
      ...createBlankState(),
      workspaceTab: 'modelo',
      programId: 'canvas-circuit',
      chassisId: reading.chassisId,
      scaleId: reading.scaleId,
      adhesionId: reading.adhesionId,
      caseName: reading.title,
      hypothesis: reading.summary,
      seed: reading.signature,
      enabledModules: reading.modules,
      circuitSignature: reading.signature,
      canvasCircuit: snapshotCanvasCircuit(parts, connections),
      emptyStudio: false,
      model,
    };
    return { state, reading };
  }

  const DNA_GLYPH_KINDS = new Set(['promoter', 'rbs', 'terminator', 'origin', 'operator', 'marker', 'sgrna']);

  function ensurePhenotypeHost(model, reading = {}) {
    const particles = model.particles || (model.particles = []);
    const glow = reading.phenotype?.glow;
    if (particles.length) {
      const host = particles[0];
      host.x = 0;
      host.y = 0;
      host.z = 0;
      host.clustered = true;
      if (glow?.color) host.color = glow.color;
      return host;
    }
    const host = {
      id: 1,
      strain: 'skin',
      label: reading.phenotype?.title || 'Huésped',
      color: glow?.color || '#79c0ff',
      x: 0,
      y: 0,
      z: 0,
      clustered: true,
      source: 'canvas',
    };
    particles.push(host);
    model.empty = false;
    model.clusteredCount = 1;
    model.freeCount = 0;
    if (!Array.isArray(model.strains) || !model.strains.length) {
      model.strains = [{ id: 'skin', label: 'Host', color: host.color }];
    }
    return host;
  }

  function ingestCircuit(model = {}, parts = [], connections = []) {
    const reading = interpretCanvasCircuit(parts, connections);
    const phenotype = reading.phenotype || {};
    if (!reading.mapped.length) {
      model.canvasIngest = {
        count: 0, mapped: 0, kinds: [], names: [], summary: reading.summary, signature: reading.signature,
        diagnosis: reading.diagnosis, phenotype, advice: reading.diagnosis?.issues || [],
      };
      return model;
    }
    const hero = ensurePhenotypeHost(model, reading);
    const colors = {
      intimin: '#7ee787', vhh: '#ff7b72', spy: '#e3b341', cohesin: '#58a6ff',
      dockerin: '#a5d6ff', cbm: '#f0883e', enzyme: '#3fb950', cargo: '#d2a8ff',
      reporter: phenotype.glow?.color || '#3fb950',
    };
    model.actors = (model.actors || []).filter((item) => item.source === 'edit' && !DNA_GLYPH_KINDS.has(item.kind));
    const pushPhenotype = (kind, host, extras = {}) => {
      const tip = outward(host, extras.dist || 12);
      (model.actors || (model.actors = [])).push({
        id: nextActorId(model.actors),
        kind,
        hostId: host.id,
        x: tip.x, y: tip.y, z: tip.z,
        ox: host.x, oy: host.y, oz: host.z,
        color: extras.color || colors[kind] || '#79c0ff',
        strain: host.strain,
        source: 'canvas',
        label: extras.label || '',
        sourcePartId: extras.sourcePartId,
        slot: extras.slot || (SURFACE_KINDS.has(kind) ? 'surface' : 'cytoplasm'),
        locus: extras.locus || 0.5,
      });
    };
    const copies = phenotype.display?.vhh || phenotype.display?.intimin
      ? 12
      : phenotype.glow
        ? 6
        : 4;
    reading.mapped.filter(item => item.kind === 'reporter').forEach((item, reporterIndex) => {
      for (let copyIndex = 0; copyIndex < copies; copyIndex += 1) {
        pushPhenotype('reporter', hero, {
          label: item.name,
          sourcePartId: item.id,
          color: reporterColor(item.name),
          slot: 'cytoplasm',
          locus: (copyIndex + 1 + reporterIndex * 0.3) / (copies + 1),
          dist: 3 + (copyIndex % 3),
        });
      }
    });
    if (phenotype.display?.intimin) {
      const name = reading.mapped.find((item) => item.kind === 'intimin')?.name || 'Intimina';
      for (let i = 0; i < copies; i += 1) pushPhenotype('intimin', hero, { label: name, slot: 'surface', locus: i / copies, dist: 11 });
    }
    if (phenotype.display?.vhh) {
      const name = reading.mapped.find((item) => item.kind === 'vhh')?.name || 'VHH';
      for (let i = 0; i < copies; i += 1) pushPhenotype('vhh', hero, { label: name, slot: 'surface', locus: (i + 0.4) / copies, dist: 14 });
    }
    if (phenotype.enzyme) {
      ['cohesin', 'dockerin', 'cbm', 'enzyme'].forEach((kind, index) => {
        if (!reading.kinds.includes(kind)) return;
        const name = reading.mapped.find((item) => item.kind === kind)?.name || kind;
        for (let i = 0; i < Math.max(2, copies - 1); i += 1) {
          pushPhenotype(kind, hero, { label: name, slot: 'surface', locus: (i + index * 0.12) / copies, dist: 12 + index });
        }
      });
    }
    if (reading.mapped.some(item => item.kind === 'cargo')) {
      const cargo = reading.mapped.filter((item) => item.kind === 'cargo');
      cargo.forEach((item, index) => {
        for (let i = 0; i < 3; i += 1) {
          pushPhenotype('cargo', hero, { label: i === 0 ? item.name : '', slot: 'cytoplasm', locus: (index + i * 0.2) / 4, dist: 5 });
        }
      });
    }
    model.phenotype = phenotype;
    model.empty = false;
    model.canvasIngest = {
      count: parts.length,
      mapped: reading.mapped.length,
      kinds: reading.kinds,
      names: reading.names,
      signature: reading.signature,
      summary: reading.summary,
      title: reading.title,
      surface: reading.surface,
      diagnosis: reading.diagnosis,
      phenotype,
      advice: reading.diagnosis?.issues || [],
      intent: phenotype.intent,
    };
    model.summary = reading.summary;
    return model;
  }

  function editEcosystem(model = {}, action = '', payload = {}) {
    const particles = model.particles || (model.particles = []);
    const actors = model.actors || (model.actors = []);
    let selected = hostById(particles, payload.id || model.selectedId);
    if (!selected && particles[0]) {
      selected = particles[0];
      model.selectedId = selected.id;
    }
    if (!particles.length && (/^attach-/.test(action) || action === 'mutate' || action === 'add-cell')) {
      particles.push({
        id: 1,
        strain: 'skin',
        label: 'Huésped',
        color: '#79c0ff',
        x: 0, y: 0, z: 0,
        clustered: true,
        source: 'edit',
      });
      selected = particles[0];
      model.selectedId = 1;
      model.empty = false;
    }
    if (action === 'select') {
      model.selectedId = Number(payload.id) || 0;
      model.selectedPart = payload.part && typeof payload.part === 'object'
        ? payload.part
        : { kind: 'cell', layer: 'consortium', id: model.selectedId };
      return model;
    }
    if (action === 'add-cell') {
      const id = nextParticleId(particles);
      const strain = payload.strain || (particles[0] && particles[0].strain) || 'skin';
      particles.push({
        id,
        strain,
        label: payload.label || 'Editada',
        color: payload.color || '#79c0ff',
        x: (selected?.x || 0) + 12,
        y: (selected?.y || 0) + 8,
        z: selected?.z || 0,
        clustered: true,
        source: 'edit',
      });
      model.selectedId = id;
    }
    if (action === 'remove' && selected && particles.length > 8) {
      model.particles = particles.filter((item) => item.id !== selected.id);
      model.actors = actors.filter((item) => item.hostId !== selected.id);
      model.selectedId = 0;
    }
    if (action === 'pin' && selected) {
      selected.pinned = !selected.pinned;
      selected.clustered = true;
    }
    if (action === 'wash') {
      const kept = particles.filter((item) => item.clustered || item.pinned);
      model.particles = kept.length >= 8
        ? kept
        : particles.filter((item, index) => item.clustered || item.pinned || index < 8);
    }
    if (action === 'scatter') {
      particles.forEach((item) => {
        if (item.pinned) return;
        item.clustered = false;
        item.vx = (item.x || 1) * 0.08;
        item.vy = (item.y || 1) * 0.08;
      });
    }
    if (action === 'tighten') {
      particles.forEach((item) => { item.clustered = true; });
    }
    const host = selected || particles[0];
    const PLACE = {
      'attach-vhh': { kind: 'vhh', color: '#ff7b72', label: 'VHH', dist: 16 },
      'attach-intimin': { kind: 'intimin', color: '#7ee787', label: 'Intimina-OM', dist: 12 },
      'attach-enzyme': { kind: 'enzyme', color: '#3fb950', label: 'Enzima acoplada', dist: 17 },
      'attach-cohesin': { kind: 'cohesin', color: '#58a6ff', label: 'Cohesina', dist: 10 },
      'attach-dockerin': { kind: 'dockerin', color: '#a5d6ff', label: 'Dockerina', dist: 13 },
      'attach-cbm': { kind: 'cbm', color: '#f0883e', label: 'CBM', dist: 14 },
      'attach-antigen': { kind: 'cargo', color: '#d2a8ff', label: 'Antígeno de superficie', dist: 15 },
      mutate: { kind: 'transmutation', color: '#f85149', label: 'Transmutación de envoltura', dist: 18 },
    };
    if (PLACE[action] && host) {
      const spec = PLACE[action];
      const tip = outward(host, spec.dist);
      actors.push({
        id: nextActorId(actors),
        kind: spec.kind,
        hostId: host.id,
        x: tip.x, y: tip.y, z: tip.z,
        ox: host.x, oy: host.y, oz: host.z,
        color: spec.color,
        strain: host.strain,
        source: 'edit',
        label: spec.label,
      });
    }
    if (action === 'attach-spy') {
      while (particles.length < 2) {
        const src = host || particles[0] || { x: 0, y: 0, z: 0, strain: 'skin', color: '#79c0ff' };
        particles.push({
          id: nextParticleId(particles),
          strain: src.strain || 'skin',
          label: 'Pareja Spy',
          color: src.color || '#79c0ff',
          x: (src.x || 0) + 12 + particles.length * 8,
          y: (src.y || 0) + 8 + particles.length * 6,
          z: src.z || 0,
          clustered: true,
          source: 'edit',
        });
      }
      const a = host || particles[0];
      const b = particles.find((item) => item.id !== a.id) || particles[1];
      actors.push({
        id: nextActorId(actors),
        kind: 'spy',
        hostId: a.id,
        toId: b.id,
        x: a.x, y: a.y, z: a.z,
        ox: b.x, oy: b.y, oz: b.z,
        color: '#e3b341',
        source: 'edit',
        label: 'SpyTag/SpyCatcher',
      });
    }
    if (action === 'attach-phage') {
      const origin = host || { x: 0, y: 0, z: 0, id: 0 };
      const tip = outward(origin, 24);
      actors.push({
        id: nextActorId(actors),
        kind: 'phage',
        hostId: origin.id || undefined,
        x: tip.x, y: tip.y, z: tip.z,
        color: '#79c0ff',
        source: 'edit',
        label: 'Fago · selección conceptual',
      });
    }
    if (action === 'add-skin') {
      const layer = clamp(Math.round((payload.skinLayers || 1)), 1, 4);
      actors.push({
        id: nextActorId(actors),
        kind: 'skin',
        x: 0, y: 36 + layer * 8, z: 0,
        size: 34 + layer * 4,
        color: '#3fb950',
        source: 'edit',
        label: `Capa piel ${layer}`,
      });
    }
    if (action === 'add-sheet') {
      actors.push({
        id: nextActorId(actors),
        kind: 'sheet',
        x: 0, y: 50, z: 0,
        size: 48,
        color: '#e3b341',
        source: 'edit',
        label: 'Plano fibrinógeno',
      });
    }
    model.contacts = collectContacts(model.particles || particles);
    model.contactCount = model.contacts.length;
    return model;
  }

  function applyAdhesionLook(state, adhesionId) {
    const id = adhesionId || state.adhesionId;
    state.adhesionId = id;
    const model = state.model || (state.model = mergeModelState({}));
    model.animate = false;
    model.playing = false;
    model.paused = true;
    if (id === 'spy-covalent') {
      model.spyBlend = 88;
      model.vhh = Math.min(Number(model.vhh) || 0, 28);
      model.fibrinogen = Math.max(Number(model.fibrinogen) || 0, 16);
    } else if (id === 'vhh-noncovalent') {
      model.spyBlend = 18;
      model.vhh = Math.max(Number(model.vhh) || 0, 82);
      model.intimin = Math.max(Number(model.intimin) || 0, 70);
      model.fibrinogen = Math.max(Number(model.fibrinogen) || 0, 64);
    } else if (id === 'hybrid-skin') {
      model.spyBlend = 72;
      model.vhh = Math.max(Number(model.vhh) || 0, 70);
      model.intimin = Math.max(Number(model.intimin) || 0, 62);
      model.fibrinogen = Math.max(Number(model.fibrinogen) || 0, 44);
      model.skinLayers = Math.max(2, Number(model.skinLayers) || 0);
    }
    return state;
  }

  function applyScaleLook(state, scaleId) {
    state.scaleId = scaleId;
    const model = state.model || (state.model = mergeModelState({}));
    model.animate = false;
    model.playing = false;
    model.paused = true;
    if (scaleId === 'cell') {
      model.count = 0;
      model.zoom = 118;
      model.explode = 0;
    } else if (scaleId === 'biofilm') {
      model.count = 64;
      model.skinLayers = Math.max(2, Number(model.skinLayers) || 0);
      model.zoom = 108;
    } else if (scaleId === 'consortium') {
      model.count = 96;
      model.zoom = 100;
    }
    return state;
  }

  function dispatchAtlasTool(input = {}, runtime = {}, toolId = '') {
    const tool = (Data.MODEL_TOOLS || []).find((item) => item.id === toolId);
    if (!tool) return { ok: false, error: 'unknown-tool', toolId };
    const state = {
      ...input,
      workspaceTab: 'modelo',
      enabledModules: Array.isArray(input.enabledModules) ? [...input.enabledModules] : [],
      model: mergeModelState(input.model),
    };
    const model = runtime && Array.isArray(runtime.particles) ? runtime : simulateConsortium(state);
    const run = String(tool.run || tool.id);
    const [kind, arg] = run.split(':');
    if (kind === 'example') {
      const next = stateFromProgram(arg);
      next.workspaceTab = 'modelo';
      if (next.model) {
        next.model.animate = false;
        next.model.playing = false;
        next.model.paused = true;
        next.model.zoom = Math.max(Number(next.model.zoom) || 0, 108);
      }
      return { ok: true, toolId, state: next, reset: true };
    }
    if (kind === 'chassis') {
      state.chassisId = arg;
      state.emptyStudio = false;
      state.model.emptyStudio = false;
      state.model.animate = false;
      state.model.playing = false;
      state.model.zoom = Math.max(Number(state.model.zoom) || 0, 108);
      return { ok: true, toolId, state, reset: true };
    }
    if (kind === 'scale') {
      state.emptyStudio = false;
      state.model.emptyStudio = false;
      applyScaleLook(state, arg);
      return { ok: true, toolId, state, reset: true };
    }
    if (kind === 'adhesion') {
      state.emptyStudio = false;
      state.model.emptyStudio = false;
      applyAdhesionLook(state, arg);
      return { ok: true, toolId, state, reset: true };
    }
    if (kind === 'io') {
      if (arg === 'shuffle') {
        state.model.seedSalt = (Number(state.model.seedSalt) || 0) + 1;
        return { ok: true, toolId, state, reset: true };
      }
      return { ok: true, toolId, state, runtime: model, action: arg };
    }
    if (kind === 'mode') {
      state.model.editTool = arg;
      return { ok: true, toolId, state, runtime: model };
    }
    if (kind === 'flag') {
      state.model[arg] = !state.model[arg];
      return { ok: true, toolId, state, runtime: model };
    }
    if (kind === 'cycle') {
      if (arg === 'isolate') {
        const ids = ['all', ...((model.strains || []).map((item) => item.id))];
        const idx = Math.max(0, ids.indexOf(state.model.isolate || 'all'));
        state.model.isolate = ids[(idx + 1) % ids.length] || 'all';
      } else if (arg === 'recolor') {
        const ids = ['strain', 'layer', 'clustered', 'heat'];
        const idx = Math.max(0, ids.indexOf(state.model.colorMode || 'strain'));
        state.model.colorMode = ids[(idx + 1) % ids.length];
      } else if (arg === 'adhesion') {
        const kits = Data.ADHESION_KITS || [];
        const idx = Math.max(0, kits.findIndex((item) => item.id === state.adhesionId));
        applyAdhesionLook(state, kits[(idx + 1) % Math.max(1, kits.length)]?.id || state.adhesionId);
        return { ok: true, toolId, state, reset: true };
      }
      return { ok: true, toolId, state, runtime: model };
    }
    if (kind === 'cam') {
      const current = state.model;
      if (arg === 'fit') {
        current.zoom = 118;
        current.explode = 0;
        current.yaw = 38;
        current.pitch = 12;
        current.animate = false;
        current.playing = false;
        current.paused = true;
      } else if (arg === 'reset') {
        current.yaw = 42;
        current.pitch = 14;
        current.zoom = 108;
        current.explode = 0;
        current.slice = 100;
        current.playing = false;
        current.animate = false;
      } else if (arg === 'orbit') {
        current.playing = !current.playing;
        current.animate = false;
      } else if (arg === 'in') current.zoom = Math.min(240, (Number(current.zoom) || 108) + 14);
      else if (arg === 'out') current.zoom = Math.max(50, (Number(current.zoom) || 108) - 14);
      else if (arg === 'explode') current.explode = Math.min(100, Math.max(48, (Number(current.explode) || 0) + 24));
      else if (arg === 'implode') current.explode = 0;
      else if (arg === 'slice') current.slice = Number(current.slice) < 90 ? 100 : 48;
      return { ok: true, toolId, state, runtime: model };
    }
    if (kind === 'edit') {
      if (arg === 'add-skin') {
        state.model.skinLayers = clamp(Math.round((Number(state.model.skinLayers) || 0) + 1), 1, 4);
        editEcosystem(model, 'add-skin', { skinLayers: state.model.skinLayers, id: model.selectedId });
      } else if (arg === 'add-sheet') {
        state.model.fibrinogen = Math.min(100, (Number(state.model.fibrinogen) || 0) + 18);
        editEcosystem(model, 'add-sheet', { id: model.selectedId });
      } else {
        editEcosystem(model, arg, { id: model.selectedId });
      }
      return { ok: true, toolId, state, runtime: model };
    }
    return { ok: false, error: 'unhandled-run', toolId, run };
  }

  function probeAtlas(state = {}, runtime = {}, extra = {}) {
    const model = mergeModelState(state.model);
    const particles = runtime.particles || [];
    const actors = runtime.actors || [];
    const kinds = actors.map((item) => (item.kind === 'vhh-mut' ? 'vhh' : item.kind));
    return {
      programId: state.programId || '',
      chassisId: state.chassisId || runtime.chassisId || '',
      scaleId: state.scaleId || runtime.scaleId || '',
      adhesionId: state.adhesionId || '',
      enabledModules: [...(state.enabledModules || [])],
      zoom: Number(model.zoom) || 0,
      yaw: Number(model.yaw) || 0,
      pitch: Number(model.pitch) || 0,
      explode: Number(model.explode) || 0,
      slice: Number(model.slice) || 0,
      animate: !!model.animate,
      playing: !!model.playing,
      showContacts: model.showContacts !== false,
      showLabels: model.showLabels !== false,
      isolate: model.isolate || 'all',
      colorMode: model.colorMode || 'strain',
      editTool: model.editTool || 'select',
      seedSalt: Number(model.seedSalt) || 0,
      skinLayers: Number(model.skinLayers) || 0,
      fibrinogen: Number(model.fibrinogen) || 0,
      spyBlend: Number(model.spyBlend) || 0,
      vhh: Number(model.vhh) || 0,
      particleCount: particles.length,
      clusteredCount: particles.filter((item) => item.clustered).length,
      pinnedCount: particles.filter((item) => item.pinned).length,
      selectedId: Number(runtime.selectedId || model.selectedId || 0),
      actorKinds: kinds,
      editKinds: actors.filter((item) => item.source === 'edit').map((item) => item.kind === 'vhh-mut' ? 'vhh' : item.kind),
      ingestMapped: Number(runtime.canvasIngest?.mapped) || 0,
      canvasNames: runtime.canvasIngest?.names || [],
      canvasKinds: runtime.canvasIngest?.kinds || [],
      canvasSignature: runtime.canvasIngest?.signature || state.circuitSignature || '',
      emptyStudio: !!(state.emptyStudio || runtime.empty || !particles.length),
      adviceCount: (runtime.canvasIngest?.advice || []).length,
      phenotypeIntent: runtime.canvasIngest?.intent || runtime.phenotype?.intent || '',
      phenotypeGlow: runtime.phenotype?.glow?.color || runtime.canvasIngest?.phenotype?.glow?.color || '',
      phenotypeTitle: runtime.phenotype?.title || runtime.canvasIngest?.title || '',
      lastAction: extra.lastAction || extra.action || '',
      lastExport: extra.lastExport || '',
    };
  }

  function atlasToolPrepare(toolId) {
    const tool = (Data.MODEL_TOOLS || []).find((item) => item.id === toolId);
    const run = String(tool?.run || toolId);
    const [kind] = run.split(':');
    const needsHost = kind === 'edit' || kind === 'cycle' || tool?.group === 'place' || tool?.group === 'edit';
    const extra = [];
    if (toolId === 'implode') extra.push('explode');
    if (toolId === 'wash' || toolId === 'tighten') extra.push('scatter');
    if (needsHost) return ['example-fibrinogen-skin', ...extra];
    return extra;
  }

  function countKind(list, kind) {
    return (list || []).filter((item) => item === kind).length;
  }

  function evaluateAtlasTool(toolId, before = {}, after = {}) {
    const tool = (Data.MODEL_TOOLS || []).find((item) => item.id === toolId);
    if (!tool) return { ok: false, error: 'unknown-tool', toolId };
    const fail = (error) => ({ ok: false, error, toolId, run: tool.run });
    const run = String(tool.run || tool.id);
    const [kind, arg] = run.split(':');
    if (kind === 'example') {
      const program = getProgram(arg);
      if (after.programId !== arg) return fail('program-id');
      if (after.animate || after.playing) return fail('example-left-animating');
      if (after.particleCount < 8) return fail('example-empty');
      const need = {
        intimin: 'intimin',
        vhh: 'vhh',
        cohesin: 'cohesin',
        dockerin: 'dockerin',
        cbm: 'cbm',
        'spy-tag': 'spy',
        'spy-catcher': 'spy',
        antigen: 'sheet',
      };
      for (const moduleId of program?.modules || []) {
        const expected = need[moduleId];
        if (expected && !after.actorKinds.includes(expected)) return fail(`example-missing-${expected}`);
      }
      return { ok: true, toolId };
    }
    if (kind === 'chassis') {
      if (after.chassisId !== arg) return fail('chassis-id');
      if (after.particleCount < 8) return fail('chassis-empty');
      if (after.animate) return fail('chassis-animating');
      return { ok: true, toolId };
    }
    if (kind === 'scale') {
      if (after.scaleId !== arg) return fail('scale-id');
      if (after.particleCount < 8) return fail('scale-empty');
      if (arg === 'cell' && after.zoom < 108) return fail('scale-cell-zoom');
      if (arg === 'consortium' && after.particleCount < 40) return fail('scale-consortium-count');
      return { ok: true, toolId };
    }
    if (kind === 'adhesion') {
      if (after.adhesionId !== arg) return fail('adhesion-id');
      if (arg === 'spy-covalent' && !after.actorKinds.includes('spy')) return fail('adhesion-spy');
      if (arg === 'vhh-noncovalent' && !after.actorKinds.includes('vhh')) return fail('adhesion-vhh');
      if (arg === 'hybrid-skin' && (!after.actorKinds.includes('spy') || !after.actorKinds.includes('vhh'))) return fail('adhesion-hybrid');
      return { ok: true, toolId };
    }
    if (kind === 'io') {
      if (arg === 'shuffle' && !(after.seedSalt > before.seedSalt)) return fail('shuffle-seed');
      if (arg === 'ingest' && !(after.ingestMapped > 0 || after.lastAction === 'ingest')) return fail('ingest-action');
      if (arg === 'snapshot' && !(after.lastExport === 'png' || after.lastExport === 'svg' || after.lastAction === 'snapshot')) return fail('snapshot-action');
      if (arg === 'shuffle' || arg === 'ingest' || arg === 'snapshot') return { ok: true, toolId };
      return fail('io-unknown');
    }
    if (kind === 'mode') {
      if (after.editTool !== arg) return fail('edit-tool');
      return { ok: true, toolId };
    }
    if (kind === 'flag') {
      if (!!after[arg] === !!before[arg]) return fail('flag-unchanged');
      return { ok: true, toolId };
    }
    if (kind === 'cycle') {
      if (arg === 'isolate' && after.isolate === before.isolate) return fail('isolate-unchanged');
      if (arg === 'recolor' && after.colorMode === before.colorMode) return fail('recolor-unchanged');
      if (arg === 'adhesion' && after.adhesionId === before.adhesionId) return fail('compare-unchanged');
      if (arg === 'isolate' || arg === 'recolor' || arg === 'adhesion') return { ok: true, toolId };
      return fail('cycle-unknown');
    }
    if (kind === 'cam') {
      if (arg === 'fit' && !(after.zoom === 118 && after.explode === 0 && after.animate === false && after.playing === false)) return fail('fit');
      if (arg === 'reset' && !(after.yaw === 42 && after.pitch === 14 && after.zoom === 108 && after.explode === 0 && after.slice === 100 && after.animate === false)) return fail('reset');
      if (arg === 'orbit' && !(after.playing !== before.playing && after.animate === false)) return fail('orbit');
      if (arg === 'in' && !(after.zoom > before.zoom || before.zoom >= 240)) return fail('zoom-in');
      if (arg === 'out' && !(after.zoom < before.zoom || before.zoom <= 50)) return fail('zoom-out');
      if (arg === 'explode' && !(after.explode >= 48 && after.explode > before.explode)) return fail('explode');
      if (arg === 'implode' && !(before.explode > 0 && after.explode === 0)) return fail('implode');
      if (arg === 'slice' && after.slice === before.slice) return fail('slice');
      if (['fit', 'reset', 'orbit', 'in', 'out', 'explode', 'implode', 'slice'].includes(arg)) return { ok: true, toolId };
      return fail('cam-unknown');
    }
    if (kind === 'edit') {
      const added = {
        'attach-intimin': 'intimin',
        'attach-vhh': 'vhh',
        'attach-enzyme': 'enzyme',
        'attach-cohesin': 'cohesin',
        'attach-dockerin': 'dockerin',
        'attach-cbm': 'cbm',
        'attach-spy': 'spy',
        'attach-phage': 'phage',
        'attach-antigen': 'cargo',
        mutate: 'transmutation',
        'add-skin': 'skin',
        'add-sheet': 'sheet',
      };
      if (arg === 'add-cell') {
        if (after.particleCount !== before.particleCount + 1) return fail('add-cell-count');
        return { ok: true, toolId };
      }
      if (added[arg]) {
        if (countKind(after.actorKinds, added[arg]) <= countKind(before.actorKinds, added[arg])) return fail(`place-${added[arg]}`);
        return { ok: true, toolId };
      }
      if (arg === 'pin') {
        if (after.pinnedCount === before.pinnedCount) return fail('pin');
        return { ok: true, toolId };
      }
      if (arg === 'tighten') {
        if (!(before.clusteredCount < before.particleCount)) return fail('tighten-not-scattered');
        if (after.clusteredCount !== after.particleCount || after.particleCount < 8) return fail('tighten');
        return { ok: true, toolId };
      }
      if (arg === 'scatter') {
        if (!(after.clusteredCount < before.clusteredCount)) return fail('scatter');
        return { ok: true, toolId };
      }
      if (arg === 'wash') {
        if (!(before.clusteredCount < before.particleCount)) return fail('wash-not-scattered');
        if (!(after.particleCount < before.particleCount)) return fail('wash');
        return { ok: true, toolId };
      }
      if (arg === 'remove') {
        if (!(after.particleCount === before.particleCount - 1 && before.particleCount > 8)) return fail('remove');
        return { ok: true, toolId };
      }
      return fail('edit-unknown');
    }
    return fail('unhandled-kind');
  }

  function runAtlasToolCheck(toolId, input = {}, runtime = {}) {
    const prepares = atlasToolPrepare(toolId);
    const seeded = stateFromProgram('fibrinogen-skin');
    let state = {
      ...seeded,
      ...input,
      model: mergeModelState({ ...(seeded.model), ...(input.model || {}) }),
      enabledModules: Array.isArray(input.enabledModules) ? [...input.enabledModules] : [...(seeded.enabledModules || [])],
      emptyStudio: false,
    };
    let model = runtime && Array.isArray(runtime.particles) ? runtime : simulateConsortium(state);
    for (const pre of prepares) {
      const step = dispatchAtlasTool(state, model, pre);
      if (step.state) state = { ...state, ...step.state, model: mergeModelState(step.state.model) };
      if (step.runtime) model = step.runtime;
    }
    const before = probeAtlas(state, model);
    const result = dispatchAtlasTool(state, model, toolId);
    if (!result.ok) return { ok: false, error: result.error || 'dispatch', toolId };
    const nextState = result.state ? { ...state, ...result.state, model: mergeModelState(result.state.model) } : state;
    const nextRuntime = result.runtime || (result.reset ? simulateConsortium(nextState) : model);
    const after = probeAtlas(nextState, nextRuntime, { lastAction: result.action || '', lastExport: result.action === 'snapshot' ? 'png' : '' });
    return { ...evaluateAtlasTool(toolId, before, after), before, after };
  }

  function applyModelPreset(model = {}, presetId = 'case') {
    const preset = (Data.MODEL_PRESETS || []).find((item) => item.id === presetId);
    const current = mergeModelState(model);
    if (!preset) return { ...current, preset: 'case' };
    return mergeModelState({ ...current, ...preset.params, preset: preset.id });
  }

  function applyModelScene(model = {}, sceneId = 'display') {
    const scene = (Data.MODEL_SCENES || []).find((item) => item.id === sceneId);
    const current = mergeModelState(model);
    if (!scene) return { ...current, scene: 'display' };
    return mergeModelState({
      ...current, intimin: 0, vhh: 0, phage: 0, diversity: 0, fibrinogen: 0,
      spyBlend: 0, skinLayers: 0, cohesin: 0, dockerin: 0, cbm: 0, enzyme: 0,
      mixAnchor: 34, mixProducer: 33, mixDisplay: 33, organization: 62, shear: 14,
      hiddenLayers: [], focusLayer: 'all', openedLayer: 'all', selectedPart: null,
      selectedId: 0, phenotype: null, emptyStudio: false, heroOnly: false,
      count: sceneId === 'display' || sceneId === 'redress' ? 1 : sceneId === 'consortium' ? 36 : 24,
      ...scene.params, scene: scene.id,
    });
  }

  function applyLiveScene(input = {}, sceneId = 'display') {
    if (!(Data.MODEL_SCENES || []).some(scene => scene.id === sceneId)) return input;
    return {
      ...input, emptyStudio: false, sceneOverride: true, enabledModules: [],
      scaleId: sceneId === 'consortium' ? 'consortium' : sceneId === 'skin' || sceneId === 'locked' ? 'biofilm' : 'cell',
      model: applyModelScene(input.model, sceneId),
    };
  }

  function compareAdhesionModels(input = {}) {
    return (Data.ADHESION_KITS || []).map((kit) => {
      const model = simulateConsortium({ ...input, adhesionId: kit.id, model: { ...mergeModelState(input.model), stick: -1 } }, { count: 28 });
      return {
        id: kit.id,
        label: kit.label,
        bond: kit.bond,
        compactness: model.compactness,
        islands: model.islands,
        svg: renderModelSvg(model, { yaw: 38, pitch: 22, zoom: 92, explode: 0, slice: 100, showHull: false, showContacts: true, showGrid: false, showAxes: false, compact: true }),
      };
    });
  }

  function seq(seed, length = 24) {
    const bases = ['A', 'C', 'G', 'T'];
    let state = parseInt(stableHash(seed), 36) >>> 0;
    let out = '';
    for (let i = 0; i < length; i += 1) {
      state = (Math.imul(state ^ (i + 1), 1664525) + 1013904223) >>> 0;
      out += bases[state % 4];
    }
    return out;
  }

  function buildChassisCircuit(input = {}) {
    if (input.programId === 'canvas-circuit' && input.canvasCircuit?.parts?.length) {
      return {
        ...JSON.parse(JSON.stringify(input.canvasCircuit)),
        id: `canvas_${input.circuitSignature}`,
        name: input.caseName || 'Circuito del canvas',
        fingerprint: input.circuitSignature,
        signature: input.circuitSignature,
        programId: 'canvas-circuit',
        status: 'conceptual-prelab',
        architecture: 'canvas',
      };
    }
    const analysis = analyzeCase(input);
    const hash = stableHash([input.programId, input.chassisId, input.scaleId, input.adhesionId].join('|'));
    const circuitId = `chassis_${token(analysis.scale.id)}_${token(analysis.chassis.id)}_${hash}`;
    const chassisTok = token(analysis.chassis.name, 'Putida');
    const programTok = token(analysis.program?.id || 'case', 'case');
    const specs = [];
    const add = (type, name, properties = {}) => {
      specs.push({ type, name, properties });
      return name;
    };
    add('promoter', `p_${programTok}`.slice(0, 32), { strength: analysis.scale.id === 'cell' ? 'medium' : 'high' });
    add('rbs', `rbs_${hash.slice(0, 4)}`);
    analysis.modules.forEach((mod, index) => {
      add(mod.type || 'cds', `${token(mod.name)}_${chassisTok}`.slice(0, 32), {
        product: mod.role,
        sequence: `ATG${seq(`${circuitId}|${mod.id}|${index}`, 54)}TAA`,
      });
    });
    add('terminator', `t_${hash.slice(0, 4)}`);
    add('operator', `prg_${programTok}_${hash.slice(0, 4)}`.slice(0, 32), { role: `chassis ${analysis.scale.id}` });

    const common = {
      chassisId: analysis.chassis.id,
      programId: analysis.program?.id || '',
      scale: analysis.scale.id,
      adhesion: analysis.adhesion.id,
      designStatus: 'conceptual-prelab',
      validated: false,
    };
    const parts = specs.map((spec, index) => ({
      id: index + 1,
      type: spec.type,
      name: spec.name,
      x: 40 + index * 66,
      y: 164,
      width: 50,
      height: 36,
      properties: { ...common, ...spec.properties },
      trace: { source: 'chassis-studio', circuitId, chassisId: analysis.chassis.id, programId: analysis.program?.id || '' },
    }));
    const connections = [];
    if (parts.length >= 3) {
      connections.push({ id: 1, type: 'activation', from: parts[0].id, to: parts[2].id, source: 'chassis-studio' });
    }
    if (parts.length >= 5) {
      connections.push({ id: 2, type: 'activation', from: parts[2].id, to: parts[parts.length - 3].id, source: 'chassis-studio' });
    }
    return {
      id: circuitId,
      name: `Chassis · ${analysis.program?.title || analysis.chassis.name} · ${analysis.scale.label}`,
      fingerprint: hash,
      architecture: analysis.scale.id,
      signature: parts.map((part) => `${part.type}:${part.name}`).join('|'),
      status: 'conceptual-prelab',
      chassisId: analysis.chassis.id,
      programId: analysis.program?.id || '',
      description: analysis.program?.goal || analysis.hypothesis,
      parts,
      connections,
    };
  }

  function buildHandoffContext(input = {}, analysis = analyzeCase(input)) {
    return {
      source: 'chassis-studio',
      chassisCase: true,
      chassis: analysis.chassis.name,
      scale: analysis.scale.label,
      adhesion: analysis.adhesion.label,
      program: analysis.program?.title || input.caseName,
      verdict: analysis.verdict,
      score: analysis.score,
      purpose: 'industrial',
      bsl: analysis.chassis.bsl,
      prompt: `Caso Chassis Studio: ${analysis.program?.title || input.caseName}. Chasis ${analysis.chassis.name}. Escala ${analysis.scale.label}. Adhesión ${analysis.adhesion.label}. Veredicto ${analysis.verdict}. Conceptual-prelab; no liberación.`,
      summary: analysis.program?.goal || input.hypothesis,
    };
  }

  function validateContract() {
    const ids = SURFACES.map((item) => item.id);
    const programIds = (Data.PROGRAMS || []).map((item) => item.id);
    const uniquePrograms = new Set(programIds);
    const circuits = (Data.PROGRAMS || []).map((program) => buildChassisCircuit(stateFromProgram(program.id)));
    const signatures = new Set(circuits.map((item) => item.signature));
    const presets = Data.MODEL_PRESETS || [];
    const tools = Data.MODEL_TOOLS || [];
    const scenes = Data.MODEL_SCENES || [];
    const live = simulateConsortium(stateFromProgram('fibrinogen-skin'), { count: 36 });
    const liveOk = live.particles.length >= 18
      && Number.isFinite(live.compactness)
      && Array.isArray(live.actors)
      && Number.isFinite(live.ecosystem?.integration);
    const anatomy = Data.ANATOMY_LAYERS || [];
    const uniqueToolIds = new Set(tools.map((item) => item.id));
    const toolResults = tools.map((item) => dispatchAtlasTool(createBlankState(), live, item.id));
    return {
      ok: ids.length === 5
        && uniquePrograms.size === programIds.length
        && signatures.size === circuits.length
        && circuits.every((item) => item.parts.length >= 6 && item.status === 'conceptual-prelab')
        && presets.length >= 6
        && tools.length >= 30
        && uniqueToolIds.size === tools.length
        && toolResults.every((item) => item.ok)
        && scenes.length >= 5
        && anatomy.length >= 10
        && liveOk,
      surfaces: ids,
      programCount: programIds.length,
      uniqueCircuits: signatures.size,
      presetCount: presets.length,
      toolCount: tools.length,
      sceneCount: scenes.length,
      failedTools: toolResults.filter((item) => !item.ok).map((item) => item.toolId),
    };
  }

  const api = {
    SURFACES,
    Data,
    text,
    getChassis,
    getAdhesion,
    getProgram,
    getScale,
    modulesFor,
    defaultModelState,
    mergeModelState,
    createBlankState,
    stateFromProgram,
    analyzeCase,
    compareAdhesion,
    simulateConsortium,
    describeModel,
    getModelView,
    projectPoint,
    renderModelSvg,
    applyModelPreset,
    applyModelScene,
    applyLiveScene,
    applyAnatomyLayer,
    applyAnatomyEdit,
    describeAnatomy,
    describeAnatomyLesson,
    describeSelection,
    describeAtlasInventory,
    atlasPartInfo,
    scoreEcosystem,
    tickEcosystem,
    ingestCircuit,
    interpretCanvasCircuit,
    applyCanvasCircuit,
    diagnoseCanvasCircuit,
    editEcosystem,
    dispatchAtlasTool,
    probeAtlas,
    evaluateAtlasTool,
    atlasToolPrepare,
    runAtlasToolCheck,
    modelFromModules,
    mapCircuitPartKind,
    snapshotCanvasCircuit,
    compareAdhesionModels,
    buildChassisCircuit,
    buildHandoffContext,
    validateContract,
  };

  global.SynBioChassisStudioWorkbench = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
