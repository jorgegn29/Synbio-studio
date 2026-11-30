(function (global) {
  'use strict';

  const Design = global.SynBioProteinDesign;
  const Core = global.SynBioFoldStudioCore;
  const $ = (selector, root = document) => root.querySelector(selector);
  const PAGE = 42;
  const LIMIT = 120;
  const PROJECT_LIMIT = 12 * 1024 * 1024;
  const DEMO = 'assets/fold-1brs-assembly.pdb';
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (value, digits = 2) => Number.isFinite(value) ? value.toFixed(digits) : '—';
  const chainName = (id) => id || 'Sin ID';
  const state = {
    template: null, chain: null, groups: new Map(), tab: 'design',
    selected: 0, page: 0, viewer: null, host: null, viewerPdb: null,
    runtime: null, checking: false, loading: false, busy: false, cancelling: false,
    error: '', notice: '', count: 4, temperature: 0.2, seed: 42, omit: '', nextId: 1,
  };
  const chain = () => state.template?.chains.find((item) => item.id === state.chain);
  const group = () => state.groups.get(state.chain);
  const locked = (index) => group().fixed.has(index) || !chain().residues[index].complete;
  const native = () => ({ id: 'native', name: 'Referencia PDB', sequence: chain().sequence, source: 'PDB', properties: Core.sequenceProperties(chain().sequence) });
  const candidate = (id) => group().candidates.find((item) => item.id === id) || native();
  const diffs = (a, b) => Design.differences(a, b, chain().residues);
  const busyAttr = () => state.busy || state.loading ? 'disabled' : '';

  function isOpen() { return $('#toolPanelContainer')?.dataset.workspacePerspective === 'protein-design'; }

  function loadTemplate(pdb, name) {
    if (state.template?.pdb === pdb) return;
    const template = Design.readTemplate(pdb);
    state.template = { ...template, pdb, name };
    state.groups = new Map(template.chains.map((item) => [item.id, {
      fixed: new Set(), draft: new Map(), candidates: [], runs: [], left: 'native', right: 'native', sort: 'recent', batch: 'all',
    }]));
    state.chain = template.chains[0].id;
    state.tab = 'design';
    state.page = state.selected = 0;
  }

  async function source(action, file) {
    if (state.busy || state.loading) return;
    state.loading = true;
    state.error = state.notice = '';
    render();
    try {
      if (action === 'demo') {
        const response = await fetch(DEMO);
        if (!response.ok) throw new Error('No se pudo abrir el ejemplo 1BRS incluido.');
        loadTemplate(await response.text(), '1BRS · Barnasa–barstar');
      } else if (action === 'fold') {
        const pdb = global.FoldStudioWorkbench?.getPdb();
        if (!pdb) throw new Error('Abre una estructura en Fold Studio antes de enviarla a Diseño.');
        loadTemplate(pdb, global.FoldStudioWorkbench.getReport()?.meta?.id || 'Estructura de Fold Studio');
      } else {
        if (!/\.(pdb|ent)$/i.test(file.name) || file.size > Design.MAX_FILE) throw new Error('Elige un .pdb o .ent de hasta 8 MiB.');
        loadTemplate(await file.text(), file.name.replace(/\.(pdb|ent)$/i, ''));
      }
    } catch (error) { state.error = error.message; }
    finally { state.loading = false; render(); }
  }

  async function checkRuntime(choose = false) {
    if (state.checking || state.busy) return;
    state.checking = true;
    render();
    try {
      const method = choose ? 'proteinDesignChoosePython' : 'proteinDesignRuntime';
      if (typeof global.synbio?.[method] !== 'function') {
        state.runtime = { ok: false, error: 'La ejecución de ProteinMPNN requiere la aplicación de escritorio. Aquí puedes explorar la plantilla, fijar residuos y preparar el diseño.' };
        return;
      }
      state.runtime = await global.synbio[method]();
      if (state.runtime.selectionError) state.error = state.runtime.selectionError;
    } catch (error) { state.runtime = { ok: false, error: error.message }; }
    finally { state.checking = false; render(); }
  }

  function addCandidates(items, origin, run = null) {
    if (group().candidates.length + items.length > LIMIT) throw new Error(`El límite de esta sesión es de ${LIMIT} candidatos por cadena.`);
    const added = items.map((item) => ({ ...item, id: `variant-${state.nextId++}`, source: origin, run,
      properties: Core.sequenceProperties(item.sequence), changes: diffs(chain().sequence, item.sequence).length }));
    group().candidates.push(...added);
    group().right = added[0].id;
    state.tab = 'results';
    state.page = 0;
  }

  async function run() {
    if (state.busy || !state.runtime?.ok || !chain()) return;
    const options = { chain: state.chain, fixed: [...group().fixed], count: Number(state.count), temperature: Number(state.temperature), seed: Number(state.seed), omit: state.omit };
    state.error = state.notice = '';
    state.busy = true;
    render();
    try {
      if (group().candidates.length + options.count > LIMIT) throw new Error(`Quedan ${LIMIT - group().candidates.length} plazas para candidatos en esta cadena.`);
      const result = await global.synbio.proteinDesignRun({ pdb: state.template.pdb, options });
      if (result.cancelled) { state.notice = 'Diseño cancelado.'; return; }
      if (!result.ok) throw new Error(result.error);
      const batch = { id: Math.max(0, ...group().runs.map((item) => item.id)) + 1, options, engine: result.engine, revision: result.revision, device: result.device, elapsedMs: result.elapsedMs, nativeScore: result.nativeScore };
      addCandidates(result.candidates.map((item) => ({ ...item, name: `L${batch.id} · ${item.name}` })), 'ProteinMPNN', batch.id);
      group().runs.push(batch);
      group().batch = 'all';
      state.notice = `${result.candidates.length} candidatos generados en ${fmt(result.elapsedMs / 1000, 1)} s.`;
    } catch (error) { state.error = error.message; }
    finally { state.busy = state.cancelling = false; render(); }
  }

  function selectResidue(index) {
    state.selected = index;
    state.page = Math.floor(index / PAGE);
    render();
  }

  function syncViewer() {
    const host = state.host;
    if (!state.template || !host?.isConnected) return;
    try {
      if (!state.viewer) {
        if (!global.SynBioMolLibrary?.createViewer) throw new Error('No está disponible el visor molecular.');
        host.innerHTML = '';
        state.viewer = global.SynBioMolLibrary.createViewer(host, { backgroundColor: '#091522', antialias: true });
      }
      const viewer = state.viewer;
      const fresh = state.viewerPdb !== state.template.pdb;
      if (fresh) {
        viewer.clear();
        viewer.addModel(state.template.pdb, 'pdb', { altLoc: 'A' });
        viewer.setClickable({}, true, (atom) => {
          const id = (atom.chain || '').trim();
          const selectedChain = state.template.chains.find((item) => item.id === id);
          const index = selectedChain?.residues.findIndex((residue) => residue.number === atom.resi && residue.insertion === (atom.icode || '').trim());
          if (index == null || index < 0 || state.loading || (state.busy && id !== state.chain)) return;
          if (id !== state.chain) switchChain(id);
          selectResidue(index);
        });
        state.viewerPdb = state.template.pdb;
      }
      const residues = chain().residues;
      const positionMap = new Map(residues.map((residue, index) => [residue.label, index]));
      const indexOf = (atom) => (atom.chain || '').trim() === state.chain ? positionMap.get(`${atom.resi}${(atom.icode || '').trim()}`) : undefined;
      const changed = state.tab === 'results'
        ? new Set(diffs(candidate(group().left).sequence, candidate(group().right).sequence).map((entry) => entry.index))
        : new Set(group().draft.keys());
      viewer.setStyle({}, { cartoon: { colorfunc: (atom) => {
        const index = indexOf(atom);
        if (index === undefined) return '#506581';
        if (changed.has(index)) return '#f8bd78';
        return locked(index) ? '#c7a3ff' : '#5ee6cc';
      }, arrows: true } });
      viewer.addStyle({ predicate: (atom) => indexOf(atom) === state.selected }, { stick: { radius: 0.22, color: '#ffe29d' } });
      if (fresh) viewer.zoomTo();
      viewer.render();
      viewer.resize();
    } catch (error) {
      if (!state.viewer) host.innerHTML = `<div class="pd-view-empty">${esc(error.message)}</div>`;
    }
  }

  function renderDesign() {
    const current = chain();
    const data = group();
    const selected = current.residues[state.selected];
    const fixedCount = current.residues.filter((_, index) => locked(index)).length;
    return `<section class="pd-card pd-controls">
      <div class="pd-card-head"><div><small>01 · RESTRICCIONES</small><h3>Define qué conservar</h3></div><span class="pd-tag">${fixedCount} fijos · ${current.residues.length - fixedCount} editables</span></div>
      <div class="pd-action-row">
        <label>Cadena de diseño <select data-pd-field="chain" ${busyAttr()}>${state.template.chains.map((item) => `<option value="${esc(item.id)}" ${item.id === state.chain ? 'selected' : ''}>${esc(chainName(item.id))} · ${item.residues.length} aa</option>`).join('')}</select></label>
        <form data-pd-form="position"><input name="residue" aria-label="Número de residuo PDB" placeholder="Ej. 42 o 42A" required><button>Ir</button></form>
        <button data-pd-action="unlock-all" ${busyAttr()} ${data.fixed.size ? '' : 'disabled'}>Quitar fijos</button>
      </div>
      ${renderTrack(current.sequence, null)}
      <div class="pd-selection"><strong>${esc(chainName(current.id))} · ${selected.aa}${esc(selected.label)}</strong>
        <button data-pd-action="lock" aria-pressed="${locked(state.selected)}" ${busyAttr()} ${selected.complete ? '' : 'disabled'}>${!selected.complete ? 'Esqueleto incompleto' : locked(state.selected) ? 'Liberar residuo' : 'Fijar residuo'}</button>
        <label>Variante manual <select data-pd-field="mutation" ${locked(state.selected) ? 'disabled' : ''} ${busyAttr()}>${[...Design.AA].map((aa) => `<option ${aa === (data.draft.get(state.selected) || selected.aa) ? 'selected' : ''}>${aa}</option>`).join('')}</select></label>
        <button data-pd-action="manual" ${busyAttr()} ${data.draft.size ? '' : 'disabled'}>Guardar variante · ${data.draft.size}</button>
      </div>
      <form class="pd-action-row pd-lock-form" data-pd-form="lock-many"><input name="positions" aria-label="Posiciones PDB para fijar" placeholder="Ej. 42A, 55–60" required ${busyAttr()}><button ${busyAttr()}>Fijar posiciones</button></form>
      <p>Las otras cadenas se conservan como contexto. Los residuos sin N, Cα, C u O quedan fijos.</p>
    </section>
    <section class="pd-card pd-controls">
      <div class="pd-card-head"><div><small>02 · GENERACIÓN LOCAL</small><h3>Genera una biblioteca</h3></div><span class="pd-tag">v_48_020</span></div>
      <form data-pd-form="run">
        <div class="pd-parameters">
          <label>Candidatos <input type="number" data-pd-field="count" min="1" max="32" value="${esc(state.count)}" required ${busyAttr()}></label>
          <label>Temperatura <input type="number" data-pd-field="temperature" min="0.05" max="1" step="0.01" value="${esc(state.temperature)}" required ${busyAttr()}></label>
          <label>Semilla <input type="number" data-pd-field="seed" min="1" max="2147483647" value="${esc(state.seed)}" required ${busyAttr()}></label>
          <label>Excluir aminoácidos <input data-pd-field="omit" placeholder="Ej. C W" maxlength="40" value="${esc(state.omit)}" ${busyAttr()}></label>
        </div>
        <p>Sube la temperatura para explorar secuencias más diversas. Los cambios se proponen para la geometría de la plantilla.</p>
        <div class="pd-action-row"><button class="pd-primary" ${state.runtime?.ok && fixedCount < current.residues.length ? busyAttr() : 'disabled'}>${state.busy ? 'Generando…' : 'Generar con ProteinMPNN'}</button>
          ${state.busy ? `<button type="button" data-pd-action="cancel" ${state.cancelling ? 'disabled' : ''}>${state.cancelling ? 'Cancelando…' : 'Cancelar'}</button>` : ''}</div>
      </form>
    </section>`;
  }

  function renderTrack(left, right) {
    const current = chain();
    const start = state.page * PAGE;
    const residues = current.residues.slice(start, start + PAGE);
    return `<div class="pd-track" aria-label="Secuencia por posición PDB">${residues.map((residue, offset) => {
      const index = start + offset;
      const aa = left[index];
      const to = right?.[index] || group().draft.get(index) || aa;
      const changed = to !== aa;
      return `<button type="button" data-pd-residue="${index}" class="${changed ? 'pd-changed' : locked(index) ? 'pd-fixed' : ''}" aria-pressed="${index === state.selected}" title="${esc(residue.label)} · ${aa}${changed ? ` → ${to}` : ''}${locked(index) ? ' · fijo' : ''}"><b>${to}</b><small>${esc(residue.label)}</small></button>`;
    }).join('')}</div><div class="pd-pager"><button data-pd-action="prev" ${start ? '' : 'disabled'} aria-label="Página anterior">←</button><span>${start + 1}–${start + residues.length} / ${current.residues.length}</span><button data-pd-action="next" ${start + PAGE < current.residues.length ? '' : 'disabled'} aria-label="Página siguiente">→</button></div>`;
  }

  function renderResults() {
    const data = group();
    const left = candidate(data.left);
    const right = candidate(data.right);
    const changes = diffs(left.sequence, right.sequence);
    const options = [native(), ...data.candidates];
    const sorted = data.candidates.filter((item) => data.batch === 'all' || String(item.run) === data.batch).reverse();
    if (data.sort === 'changes') sorted.sort((a, b) => a.changes - b.changes);
    if (data.sort === 'score' && data.batch !== 'all') sorted.sort((a, b) => (a.score ?? Infinity) - (b.score ?? Infinity));
    const properties = right.properties;
    const optionTags = (id) => options.map((item) => `<option value="${item.id}" ${item.id === id ? 'selected' : ''}>${esc(item.name)}</option>`).join('');
    const mutation = changes.find((item) => item.index === state.selected);
    return `<section class="pd-card">
      <div class="pd-card-head"><div><small>03 · COMPARACIÓN</small><h3>Variantes · ${esc(chainName(state.chain))}</h3></div><button data-pd-action="import-fasta" ${busyAttr()}>Importar FASTA</button></div>
      <div class="pd-action-row"><label>Base <select data-pd-field="left">${optionTags(data.left)}</select></label><label>Candidato <select data-pd-field="right">${optionTags(data.right)}</select></label></div>
      <div class="pd-metrics"><span><b>${changes.length}</b> sustituciones</span><span><b>${fmt(100 * (1 - changes.length / right.sequence.length), 1)}%</b> identidad</span><span><b>${fmt(properties.molecularWeight / 1000, 1)} kDa</b> masa</span><span><b>${fmt(properties.isoelectricPoint)}</b> pI</span><span><b>${fmt(properties.chargeAtPh7, 1)}</b> carga a pH 7</span></div>
      ${renderTrack(left.sequence, right.sequence)}
      <div class="pd-selection"><strong>${esc(chain().residues[state.selected].label)} · ${mutation ? `${mutation.from} → ${mutation.to}` : right.sequence[state.selected]}</strong>
        ${changes.length ? `<label>Saltar a un cambio <select data-pd-field="jump"><option value="">Elegir…</option>${changes.map((item) => `<option value="${item.index}">${item.from}${esc(item.label)}${item.to}</option>`).join('')}</select></label>` : ''}
        <button data-pd-action="fold-variant" class="pd-primary" ${right.id === 'native' || right.sequence.length < 16 ? 'disabled' : ''}>Predecir y comparar en Fold</button>
      </div>
      <p>La predicción en Fold usa ESMFold. Si el motor local no está disponible, Fold envía la secuencia a ESM Atlas.</p>
    </section>
    <section class="pd-card">
      <div class="pd-card-head"><div><small>BIBLIOTECA · ${sorted.length} CANDIDATOS</small><h3>Secuencias del proyecto</h3></div><div class="pd-action-row"><select data-pd-field="batch" aria-label="Filtrar por lote"><option value="all">Todos los lotes</option>${data.runs.map((batch) => `<option value="${batch.id}" ${data.batch === String(batch.id) ? 'selected' : ''}>Lote ${batch.id}</option>`).join('')}</select><select data-pd-field="sort" aria-label="Ordenar candidatos"><option value="recent" ${data.sort === 'recent' ? 'selected' : ''}>Más recientes</option><option value="changes" ${data.sort === 'changes' ? 'selected' : ''}>Menos cambios</option>${data.batch !== 'all' ? `<option value="score" ${data.sort === 'score' ? 'selected' : ''}>Menor NLL del lote</option>` : ''}</select></div></div>
      ${sorted.length ? `<div class="pd-table-wrap"><table><thead><tr><th>Variante</th><th>Origen</th><th>Cambios vs. PDB</th><th title="Pérdida del modelo sobre las posiciones diseñadas">NLL diseño</th></tr></thead><tbody>${sorted.map((item) => `<tr class="${item.id === right.id ? 'pd-current' : ''}"><td><button data-pd-candidate="${item.id}">${esc(item.name)}</button></td><td>${esc(item.source)}</td><td>${item.changes}</td><td>${fmt(item.score, 3)}</td></tr>`).join('')}</tbody></table></div>` : '<p>Genera, edita o importa una secuencia de la misma longitud para empezar a comparar.</p>'}
      <div class="pd-action-row"><button data-pd-action="fasta" ${sorted.length ? '' : 'disabled'}>Exportar FASTA</button><button data-pd-action="csv" ${sorted.length ? '' : 'disabled'}>Exportar CSV</button><button data-pd-action="report">Informe JSON</button></div>
      <p>NLL indica el ajuste al modelo para las posiciones diseñadas. Compara esa cifra dentro del mismo lote y evalúa el plegamiento por separado.</p>
    </section>
    ${data.runs.length ? `<section class="pd-card"><div class="pd-card-head"><div><small>REPRODUCIBILIDAD</small><h3>Historial de lotes</h3></div></div>${[...data.runs].reverse().map((batch) => `<div class="pd-run"><b>Lote ${batch.id}</b><span>${batch.options.count} secuencias · T ${batch.options.temperature} · semilla ${batch.options.seed} · ${esc(batch.device)} · ${fmt(batch.elapsedMs / 1000, 1)} s</span></div>`).join('')}</section>` : ''}`;
  }

  function render() {
    if (!isOpen()) return;
    const template = state.template;
    const engine = state.runtime;
    $('#pdEngine').innerHTML = `<span class="pd-status ${engine?.ok ? 'pd-ready' : ''}">${state.checking ? 'Comprobando Python…' : engine?.ok ? `Motor local · ${esc(engine.device)}` : 'Motor por configurar'}</span><button data-pd-action="python" ${state.checking || state.busy ? 'disabled' : ''}>Elegir Python</button>`;
    $('#pdSource').innerHTML = `<div><small>PLANTILLA ESTRUCTURAL</small><h3>${esc(template?.name || 'Carga una proteína')}</h3>${template ? `<span>${template.length} residuos · ${template.chains.length} cadenas${template.omitted ? ` · ${template.omitted} residuos fuera del diseño` : ''}</span>` : ''}</div>
      <div class="pd-action-row"><button data-pd-action="pdb" ${busyAttr()}>Abrir PDB</button><button data-pd-action="fold" ${global.FoldStudioWorkbench?.getPdb() ? busyAttr() : 'disabled'}>Traer de Fold</button><button data-pd-action="demo" ${busyAttr()}>Ejemplo 1BRS</button><button data-pd-action="open-project" ${busyAttr()}>Abrir proyecto</button>${template ? `<button data-pd-action="save-project" ${busyAttr()}>Guardar proyecto</button>` : ''}</div>`;
    $('#pdAlerts').innerHTML = [state.error, !engine?.ok && engine?.error].filter(Boolean).map((error) => `<div role="alert" class="pd-alert">${esc(error)}</div>`).join('')
      + (state.notice || state.loading || state.busy ? `<div role="status" class="pd-notice">${esc(state.loading ? 'Leyendo la plantilla…' : state.busy ? 'ProteinMPNN está generando secuencias en tu equipo…' : state.notice)}</div>` : '');
    $('#pdNav').innerHTML = template ? `<button data-pd-tab="design" aria-pressed="${state.tab === 'design'}">Diseño</button><button data-pd-tab="results" aria-pressed="${state.tab === 'results'}">Candidatos · ${group().candidates.length}</button>` : '';
    $('#pdLayout').hidden = !template;
    $('#pdWelcome').hidden = !!template;
    if (!template) return;
    $('#pdWork').innerHTML = state.tab === 'results' ? renderResults() : renderDesign();
    syncViewer();
  }

  function switchChain(id) {
    if (!state.groups.has(id) || state.busy) return;
    state.chain = id;
    state.selected = state.page = 0;
  }

  function download(suffix, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.template.name.replace(/[^a-z0-9._-]+/gi, '-').slice(0, 60)}-${chainName(state.chain)}-${suffix}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function saveProject() {
    const groups = Array.from(state.groups, ([id, data]) => ({
      id, fixed: [...data.fixed], draft: [...data.draft], runs: data.runs,
      candidates: data.candidates.map(({ name, sequence, source, run, score, globalScore }) => ({ name, sequence, source, run, score, globalScore })),
    }));
    download('project.synprotein.json', JSON.stringify({ version: 1, name: state.template.name, pdb: state.template.pdb, chain: state.chain, groups }), 'application/json');
  }

  async function openProject(file) {
    if (!file || state.busy || state.loading) return;
    state.loading = true;
    state.error = state.notice = '';
    render();
    try {
      if (file.size > PROJECT_LIMIT) throw new Error('El proyecto debe ocupar menos de 12 MiB.');
      const project = JSON.parse(await file.text());
      if (project?.version !== 1 || !Array.isArray(project.groups) || typeof project.name !== 'string') throw new Error('El archivo no es un proyecto de Protein Design Studio.');
      const template = Design.readTemplate(project.pdb);
      const groups = new Map();
      for (const item of template.chains) {
        const saved = project.groups.find((entry) => entry?.id === item.id);
        if (!saved || !Array.isArray(saved.candidates) || saved.candidates.length > LIMIT || !Array.isArray(saved.runs)
          || saved.runs.length > LIMIT || !Array.isArray(saved.fixed) || !Array.isArray(saved.draft)) throw new Error('El proyecto contiene una biblioteca o una cadena inválida.');
        const validIndex = (index) => Number.isInteger(index) && index >= 0 && index < item.residues.length;
        const fixed = new Set(saved.fixed.filter(validIndex));
        const draft = new Map(saved.draft.filter((entry) => Array.isArray(entry) && validIndex(entry[0]) && !fixed.has(entry[0])
          && item.residues[entry[0]].complete && Design.validSequence(entry[1], 1) && entry[1] !== item.sequence[entry[0]]));
        const runs = saved.runs.filter((batch) => Number.isSafeInteger(batch?.id) && batch.id >= 1 && batch.id <= LIMIT && Number.isInteger(batch.options?.count)
          && Number.isFinite(batch.options.temperature) && Number.isInteger(batch.options.seed) && Number.isFinite(batch.elapsedMs));
        const candidates = saved.candidates.map((variant) => {
          if (!Design.validSequence(variant?.sequence, item.sequence.length)) throw new Error('El proyecto contiene una secuencia incompatible con la plantilla.');
          const { sequence, score, globalScore } = variant;
          return { id: `variant-${state.nextId++}`, name: String(variant.name || 'Variante').slice(0, 100), sequence,
            source: String(variant.source || 'Proyecto').slice(0, 40), run: Number.isInteger(variant.run) ? variant.run : null,
            score: Number.isFinite(score) ? score : null, globalScore: Number.isFinite(globalScore) ? globalScore : null,
            properties: Core.sequenceProperties(sequence), changes: Design.differences(item.sequence, sequence, item.residues).length };
        });
        groups.set(item.id, { fixed, draft, candidates, runs, left: 'native', right: candidates.at(-1)?.id || 'native', sort: 'recent', batch: 'all' });
      }
      state.template = { ...template, pdb: project.pdb, name: project.name.slice(0, 180) };
      state.groups = groups;
      state.chain = groups.has(project.chain) ? project.chain : template.chains[0].id;
      state.tab = group().candidates.length ? 'results' : 'design';
      state.selected = state.page = 0;
      state.notice = 'Proyecto recuperado.';
    } catch (error) { state.error = error.message; }
    finally { state.loading = false; render(); }
  }

  function lockPositions(value) {
    const positions = new Map(chain().residues.map((residue, index) => [residue.label.toUpperCase(), index]));
    const ranges = value.toUpperCase().split(',').map((part) => {
      const text = part.trim();
      const range = text.match(/^(-?\d+[A-Z]?)\s*[-–]\s*(-?\d+[A-Z]?)$/);
      const first = positions.get(range?.[1] || text);
      const last = positions.get(range?.[2] || text);
      if (first === undefined || last === undefined || first > last) throw new Error(`Revisa la posición o tramo «${text}» en esta cadena.`);
      return [first, last];
    });
    for (const [first, last] of ranges) {
      for (let index = first; index <= last; index += 1) {
        group().fixed.add(index);
        group().draft.delete(index);
      }
    }
  }

  function exportResults(action) {
    const data = group();
    const sequences = [native(), ...data.candidates];
    const visible = data.candidates.filter((item) => data.batch === 'all' || String(item.run) === data.batch);
    if (action === 'fasta') {
      download('variants.fasta', [native(), ...visible].map((item) => Core.toFasta(item.sequence, item.name.replace(/[\r\n>]/g, ' '))).join('\n'), 'text/plain');
    } else if (action === 'csv') {
      const quote = (value) => `"${String(value ?? '').replace(/^([\s]*[=+\-@])/, "'$1").replace(/"/g, '""')}"`;
      const rows = visible.map((item) => [item.name, item.source, item.run, item.score, item.globalScore, item.changes, item.sequence].map(quote).join(','));
      download('variants.csv', ['name,source,batch,design_nll,global_nll,substitutions,sequence', ...rows].join('\r\n'), 'text/csv');
    } else {
      download('design.json', JSON.stringify({ template: state.template.name, chain: state.chain, positions: chain().residues.map((residue) => residue.label), fixedPositions: chain().residues.filter((_, index) => locked(index)).map((residue) => residue.label), runs: data.runs, sequences }, null, 2), 'application/json');
    }
  }

  async function importFasta(file) {
    if (!file || !chain() || state.busy || state.loading) return;
    const template = state.template;
    const chainId = state.chain;
    try {
      if (file.size > 1024 * 1024) throw new Error('El FASTA debe pesar menos de 1 MiB.');
      const records = Design.readFasta(await file.text());
      if (state.template !== template || state.chain !== chainId || state.busy || state.loading) return;
      if (!records.length || records.some((item) => !Design.validSequence(item.sequence, chain().sequence.length))) {
        throw new Error(`Cada registro FASTA debe tener ${chain().sequence.length} aminoácidos estándar.`);
      }
      addCandidates(records.map((item, index) => ({ ...item, name: item.name.slice(0, 100) || `FASTA ${index + 1}` })), 'FASTA');
      state.error = '';
    } catch (error) { state.error = error.message; }
    render();
  }

  function action(name) {
    switch (name) {
      case 'close': hide({ restoreSurface: true }); return;
      case 'python': void checkRuntime(true); return;
      case 'pdb': $('#pdFile').click(); return;
      case 'import-fasta': $('#pdFasta').click(); return;
      case 'open-project': $('#pdProject').click(); return;
      case 'save-project': saveProject(); return;
      case 'demo': case 'fold': void source(name); return;
      case 'cancel':
        state.cancelling = true;
        void global.synbio.proteinDesignCancel().catch(() => { state.cancelling = false; render(); });
        break;
      case 'center': state.viewer?.zoomTo(); state.viewer?.render(); return;
      case 'prev': state.page -= 1; break;
      case 'next': state.page += 1; break;
      case 'unlock-all': group().fixed.clear(); break;
      case 'lock':
        if (group().fixed.has(state.selected)) group().fixed.delete(state.selected);
        else { group().fixed.add(state.selected); group().draft.delete(state.selected); }
        break;
      case 'manual': {
        const draft = group().draft;
        const sequence = [...chain().sequence].map((aa, index) => draft.get(index) || aa).join('');
        try { addCandidates([{ name: `Manual ${state.nextId}`, sequence }], 'Manual'); draft.clear(); state.error = ''; }
        catch (error) { state.error = error.message; }
        break;
      }
      case 'fold-variant': {
        if (global.FoldStudioWorkbench.isBusy()) {
          state.error = 'Fold Studio ya está analizando otra estructura. Cuando termine, puedes enviar esta variante.';
          break;
        }
        const item = candidate(group().right);
        void global.FoldStudioWorkbench.predictVariant(item.sequence, {
          label: item.name, referenceLabel: state.template.name + ' · ' + chainName(state.chain), referencePdb: Design.chainPdb(state.template.pdb, state.chain),
        });
        return;
      }
      case 'fasta': case 'csv': case 'report': exportResults(name); return;
    }
    render();
  }

  function bind(root) {
    root.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.pdAction) action(button.dataset.pdAction);
      else if (button.dataset.pdTab) { state.tab = button.dataset.pdTab; render(); }
      else if (button.dataset.pdResidue) {
        selectResidue(Number(button.dataset.pdResidue));
        $(`[data-pd-residue="${button.dataset.pdResidue}"]`, root)?.focus({ preventScroll: true });
      } else if (button.dataset.pdCandidate) { group().right = button.dataset.pdCandidate; render(); }
    });
    root.addEventListener('input', (event) => {
      const key = event.target.dataset.pdField;
      if (['count', 'temperature', 'seed', 'omit'].includes(key)) state[key] = event.target.value;
    });
    root.addEventListener('change', (event) => {
      const { value, dataset } = event.target;
      switch (dataset.pdField) {
        case 'chain': switchChain(value); break;
        case 'left': case 'right': case 'sort': group()[dataset.pdField] = value; break;
        case 'batch':
          group().batch = value;
          if (value === 'all' && group().sort === 'score') group().sort = 'recent';
          break;
        case 'jump': if (value) selectResidue(Number(value)); return;
        case 'mutation':
          if (value === chain().sequence[state.selected]) group().draft.delete(state.selected);
          else group().draft.set(state.selected, value);
          break;
        default: return;
      }
      render();
    });
    root.addEventListener('submit', (event) => {
      event.preventDefault();
      if (event.target.dataset.pdForm === 'run') { void run(); return; }
      if (event.target.dataset.pdForm === 'lock-many') {
        try { lockPositions(event.target.elements.positions.value); state.error = ''; }
        catch (error) { state.error = error.message; }
        render();
        return;
      }
      const input = event.target.elements.residue;
      const index = chain().residues.findIndex((residue) => residue.label.toUpperCase() === input.value.trim().toUpperCase());
      if (index >= 0) selectResidue(index);
      else { state.error = 'Ese número PDB no aparece en la cadena seleccionada.'; render(); }
    });
    $('#pdFile').addEventListener('change', (event) => { const file = event.target.files[0]; event.target.value = ''; if (file) void source('file', file); });
    $('#pdFasta').addEventListener('change', (event) => { const file = event.target.files[0]; event.target.value = ''; void importFasta(file); });
    $('#pdProject').addEventListener('change', (event) => { const file = event.target.files[0]; event.target.value = ''; void openProject(file); });
  }

  function open() {
    if (isOpen()) { render(); return true; }
    const panel = $('#toolPanelContainer');
    if (!panel) return false;
    for (const selector of ['#welcomeScreen', '#editorContainer', '#circuitCanvasContainer']) {
      const surface = $(selector);
      if (surface) surface.style.display = 'none';
    }
    panel.dataset.workspacePerspective = 'protein-design';
    panel.classList.add('pd-host');
    panel.style.display = 'flex';
    panel.innerHTML = `<div class="pd-shell"><header class="pd-header"><div class="pd-brand"><span>✳</span><div><small>SYNBIO STUDIO / INGENIERÍA MOLECULAR</small><h2>Protein Design Studio</h2></div></div><div id="pdEngine" class="pd-action-row"></div><button data-pd-action="close" aria-label="Cerrar diseño de proteínas">×</button></header>
      <main class="pd-body"><div id="pdSource" class="pd-source"></div><div id="pdAlerts"></div><nav id="pdNav" class="pd-nav" aria-label="Etapas de diseño"></nav>
      <div id="pdWelcome" class="pd-welcome"><div><small>DISEÑO DE SECUENCIAS CON PROTEINMPNN</small><h1>Rediseña una proteína<br><em>desde su estructura.</em></h1><p>Escoge qué residuos conservar, genera una biblioteca de secuencias y examina las sustituciones sobre la plantilla 3D.</p><div class="pd-action-row"><button data-pd-action="demo" class="pd-primary">Explorar 1BRS</button><button data-pd-action="pdb">Abrir mi estructura</button></div></div><div class="pd-steps"><div><b>01</b><span>Selecciona una cadena y fija posiciones</span></div><div><b>02</b><span>Genera secuencias en local o edítalas a mano</span></div><div><b>03</b><span>Compara sustituciones y envía la variante a Fold</span></div></div></div>
      <div id="pdLayout" class="pd-layout" hidden><section class="pd-visual"><div class="pd-visual-head"><div><small>ESTRUCTURA DE REFERENCIA</small><h3>Mapa molecular</h3></div><button data-pd-action="center">Centrar</button></div><div id="pdViewport"></div><div class="pd-legend"><span>Cadena activa</span><span>Fijo</span><span>Cambio de secuencia</span></div><p>El visor marca las posiciones sobre el PDB de partida.</p></section><div id="pdWork" class="pd-work"></div></div>
      </main><input type="file" id="pdFile" accept=".pdb,.ent" hidden><input type="file" id="pdFasta" accept=".fa,.fasta,.faa,.txt" hidden><input type="file" id="pdProject" accept=".json" hidden></div>`;
    const host = $('#pdViewport');
    if (state.host) host.replaceWith(state.host);
    else state.host = host;
    bind($('.pd-shell', panel));
    render();
    if (!state.runtime) void checkRuntime();
    global._synbioAPI?.relayout?.();
    return true;
  }

  function hide({ restoreSurface = false } = {}) {
    if (!isOpen()) return false;
    const panel = $('#toolPanelContainer');
    delete panel.dataset.workspacePerspective;
    panel.classList.remove('pd-host');
    panel.style.display = 'none';
    panel.replaceChildren();
    if (restoreSurface) {
      const editor = $('#editorContainer');
      if (editor) editor.style.display = '';
      global._synbioAPI?.relayout?.();
    }
    return true;
  }

  global.ProteinDesignWorkbench = { open, hide, isOpen, fromFold: () => source('fold'),
    getCellForgeCandidate() {
      if (!state.template || !state.chain) return null;
      const item = candidate(group().right);
      return { name: item.name, sequence: item.sequence, source: `Protein Design · ${item.source} · cadena ${state.chain}` };
    },
    async fromStructure(pdb, chainId, positions = []) {
      if (state.busy || state.loading) throw new Error('Espera a que termine el trabajo de Protein Design.');
      loadTemplate(pdb, 'Estructura enviada desde Fold Studio');
      const selectedChain = state.template.chains.find((item) => item.id === chainId);
      if (!selectedChain) throw new Error('No se encuentra esa cadena en la plantilla.');
      state.chain = chainId;
      const fixed = new Set(positions.map((p) => `${p.number}:${p.insertion || ''}`));
      selectedChain.residues.forEach((residue, index) => {
        if (fixed.has(`${residue.number}:${residue.insertion || ''}`)) group().fixed.add(index);
      });
      state.tab = 'design';
      state.notice = `${positions.length} posiciones de interfaz enviadas para conservar.`;
      global._synbioAPI?.openSidebarPanel?.('protein-design');
    },
  };
})(window);
