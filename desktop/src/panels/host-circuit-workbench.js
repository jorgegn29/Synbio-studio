(function (global) {
  'use strict';
  const C = global.HostCircuitCore;
  const H = global.HostSystemContext;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const state = { org: null, source: '', name: '', documentKey: '', settings: {}, brief: {}, decisions: {}, model: {}, useModel: false, busy: false, runId: '', error: '', notice: '' };
  const drafts = new Map();
  function dossier() {
    return H.normalize({ version: 1, organism: state.org, settings: state.settings, brief: state.brief, decisions: state.decisions, model: state.useModel ? state.model : null });
  }
  function selectOrganism(org) {
    if (state.org) cacheDraft();
    state.org = org;
    const defaults = { settings: { compartment: 'nuclear', template: 'dna', t7: false, expression: 'unspecified' }, brief: {}, decisions: {}, model: {}, useModel: false, runId: '' };
    const draft = drafts.get(`${state.documentKey}:${org.name}`);
    const reusable = draft?.sourceSnapshot === state.source;
    Object.assign(state, defaults, reusable ? draft : {});
    if (!reusable) {
      try {
        const saved = H.read(state.source);
        if (saved?.organism.name === org.name) Object.assign(state, { settings: saved.settings, brief: saved.brief, decisions: saved.decisions, model: saved.model || {}, useModel: !!saved.model });
      } catch (error) { state.error = error.message; }
    }
  }
  function cacheDraft() {
    drafts.set(`${state.documentKey}:${state.org.name}`, { sourceSnapshot: state.source, settings: { ...state.settings }, brief: { ...state.brief }, decisions: { ...state.decisions }, model: { ...state.model }, useModel: state.useModel, runId: state.runId });
  }
  async function saveDossier() {
    const current = read();
    if (current.text !== state.source) throw new Error('El circuito cambió. Trae el circuito activo antes de guardar.');
    const saved = await global._synbioAPI.saveHostPassport(dossier(), state.source);
    const next = read(); state.source = next.text; state.name = next.name; state.documentKey = next.key;
    return saved;
  }
  const root = () => document.getElementById('hostCircuitWorkbench');
  const all = () => (global.SynBioData?.organisms || []).flatMap((g) => g.items.map((item) => ({ ...item, category: g.category })));
  const read = () => {
    const app = global._synbioState;
    return { text: app?.activeFile?.model?.getValue?.() || app?.editor?.getValue?.() || '', name: app?.activeFile?.name || 'Texto del editor', key: app?.activeFile?.path || app?.activeFile?.tabId || app?.activeFile?.name || 'no-file' };
  };
  function download(name, body, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([body], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function render() {
    if (!root()) return;
    const scroll = root().querySelector('main')?.scrollTop || 0;
    const result = C.audit(state.source, state.org, state.settings);
    const organisms = all();
    root().innerHTML = `<header><div><small>SYNBIO EXPLORER / HOSPEDADOR Y CIRCUITO</small><h2>Sistema de expresión · ${esc(state.org.name)}</h2></div><button data-hc="close">Cerrar</button></header><main>
      <div class="hc-actions"><label>Sistema seleccionado<select id="hcOrganism">${organisms.map((org, i) => `<option value="${i}" ${org.name === state.org.name ? 'selected' : ''}>${esc(org.name)}</option>`).join('')}</select></label><button data-hc="refresh">Traer circuito activo</button><button data-hc="apply">Aplicar este hospedador al circuito</button><button data-hc="parts">Abrir partes para este hospedador</button></div>
      <p>${esc(state.name)} · ${esc(result.profile.transcription)} · traducción ${esc(result.profile.translation)}</p>
      <div class="hc-actions">${result.profile.family === 'plant' ? '<label>Compartimento<select id="hcCompartment"><option value="nuclear">Nuclear</option><option value="plastid">Plástido</option></select></label>' : ''}${result.profile.family === 'cell-free' ? '<label>Plantilla<select id="hcTemplate"><option value="dna">ADN</option><option value="rna">RNA</option></select></label>' : ''}<label><input id="hcT7" type="checkbox" ${state.settings.t7 ? 'checked' : ''}> T7 RNAP disponible según el sistema documentado</label></div>
      <p class="hc-notice" role="status">${esc(state.error || state.notice)}</p>${renderDossier(result.profile)}<section><h3>Revisión del circuito</h3><p><b>${esc(result.status)}</b> · ${result.items.length} partes reconocidas · ${result.conflicts} conflictos · ${result.missing} elementos/contextos pendientes</p><div class="hc-findings">${result.findings.map((f) => `<article class="hc-${f.status}"><b>${esc(f.title)}</b><p>${esc(f.detail)}</p>${f.line ? `<button data-hc="line" data-line="${f.line}">Línea ${f.line} · ${esc(f.part)}</button>` : ''}</article>`).join('')}</div></section>
      <details><summary>Circuito analizado · editar o pegar otro diseño</summary><textarea id="hcSource" spellcheck="false" aria-label="Circuito para comparar">${esc(state.source)}</textarea><button data-hc="reanalyze">Analizar este texto</button></details>
      <section><h3>El mismo circuito frente a todos los sistemas</h3><p>La matriz compara arquitectura declarada. Las revisiones pendientes identifican dónde falta evidencia específica. Puedes seleccionar cualquier fila para examinar sus motivos.</p><div class="hc-table"><table><thead><tr><th>Sistema</th><th>Familia</th><th>Conflictos</th><th>Pendientes</th><th>Interpretación</th></tr></thead><tbody>${organisms.map((org, i) => {
        const check = C.audit(state.source, org, org.name === state.org.name ? state.settings : {});
        return `<tr><td><button data-hc="select" data-index="${i}">${esc(org.name)}</button></td><td>${esc(check.profile.family)}</td><td>${check.conflicts}</td><td>${check.findings.filter((f) => f.status !== 'context').length}</td><td>${esc(check.status)}</td></tr>`;
      }).join('')}</tbody></table></div></section><section><h3>Conservar el contexto y la evidencia</h3><div class="hc-actions"><button data-hc="json">Informe JSON con circuito</button><button data-hc="csv">Matriz CSV</button><button data-hc="evidence">Registrar revisión en Mapa Vivo</button></div><p>Esta revisión utiliza reglas de arquitectura sobre los identificadores declarados. Los elementos desconocidos requieren comprobación. El rendimiento necesita datos del sistema.</p><p>Referencias de contexto <a href="https://purefrex.genefrontier.com/resources/faq/faq_template_dna.html" target="_blank" rel="noopener">PUREfrex</a> · <a href="https://www.thermofisher.com/us/en/home/life-science/protein-biology/protein-biology-learning-center/protein-biology-resource-library/protein-expression-handbook/pex-handbook-insect-cell-based-protein-expression.html" target="_blank" rel="noopener">Expresión en insectos</a></p></section></main>`;
    const compartment = root().querySelector('#hcCompartment'); if (compartment) compartment.value = state.settings.compartment;
    const template = root().querySelector('#hcTemplate'); if (template) template.value = state.settings.template;
    root().querySelector('main').scrollTop = scroll;
    if (state.busy) root().querySelectorAll('button,input,select,textarea').forEach((el) => { el.disabled = true; });
  }
  function renderDossier(profile) {
    const plan = H.plan(state.org, profile.family);
    const input = (key, label, value, group = 'brief', type = 'text') => `<label>${esc(label)}<input data-dossier="${group}" data-key="${key}" type="${type}" ${type === 'number' ? 'step="any"' : ''} maxlength="1500" value="${esc(value ?? '')}"></label>`;
    const rates = { k_txn: 'Transcripción · moléculas/min', k_tln: 'Traducción · min⁻¹', d_mRNA: 'Pérdida mRNA · min⁻¹', d_protein: 'Pérdida proteína · min⁻¹', k_mat: 'Maduración · min⁻¹', molToNM: 'Conversión · nM/molécula' };
    return `<section class="hc-dossier"><small>PAPEL DEL SISTEMA EN TU PROYECTO</small><h3>${esc(plan.role)}</h3><div class="hc-form-grid">${input('objective', 'Objetivo del circuito', state.brief.objective)}${input('readout', 'Señal o variable de respuesta', state.brief.readout)}${input('unit', 'Unidad de medición', state.brief.unit)}${input('criterion', 'Criterio de aceptación', state.brief.criterion)}${input('evidence', 'Evidencia, lote o referencia del sistema', state.brief.evidence)}</div>
      ${profile.family === 'insect' ? `<label>Modalidad<select data-dossier="settings" data-key="expression">${[['unspecified','Por documentar'],['host','Maquinaria celular'],['viral','Sistema asociado a baculovirus']].map(([id, label]) => `<option value="${id}" ${state.settings.expression === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>` : ''}
      <h4>Decisiones que acompañan al circuito</h4><div class="hc-task-grid">${plan.tasks.map((task) => `<article><b>${esc(task.title)}</b><p>${esc(task.detail)}</p><select data-dossier="decisions" data-key="${task.id}">${[['pending','Pendiente'],['documented','Documentado por el usuario'],['not-applicable','No aplica según el usuario']].map(([value, title]) => `<option value="${value}" ${(state.decisions[task.id] || 'pending') === value ? 'selected' : ''}>${title}</option>`).join('')}</select></article>`).join('')}</div>
      <details class="hc-model" ${state.useModel ? 'open' : ''}><summary>Parámetros propios para explorar el sistema en Simulación</summary><p>El modelo agregado de expresión requiere tasas y conversión coherentes con este sistema. Registra su fuente. Para cell-free, revisa además la duración útil y el agotamiento de recursos.</p><label><input id="hcUseModel" type="checkbox" ${state.useModel ? 'checked' : ''}> Incluir parámetros declarados</label>${state.useModel ? `<div class="hc-form-grid">${Object.entries(rates).map(([key, label]) => input(key, label, state.model[key], 'model', 'number')).join('')}${input('evidence', 'Fuente o justificación de parámetros', state.model.evidence, 'model')}</div>` : ''}</details>
      <div class="hc-actions"><button data-hc="save-dossier">Guardar dossier en BioScript</button><button data-hc="lab-run">Preparar experimento en Lab Run</button><button data-hc="simulation">Abrir este sistema en Simulación</button><button data-hc="canvas-context">Abrir circuito en Canvas</button><button data-hc="legacy-cockpit">Herramientas del sistema</button></div><p>El dossier se guarda como comentario estructurado en el BioScript y viaja con el archivo. Las decisiones documentadas indican declaraciones del usuario.</p>${state.runId ? `<button data-hc="open-run">Abrir último experimento preparado</button>` : ''}</section>`;
  }
  async function action(event) {
    const button = event.target.closest('[data-hc]'); if (!button) return;
    if (state.busy) return;
    const action = button.dataset.hc; state.error = state.notice = '';
    try {
      if (action === 'close') { root().remove(); return; }
      if (action === 'refresh') {
        let saved = null; try { saved = H.read(read().text); } catch (_) {}
        open(saved?.organism || state.org); return;
      }
      if (action === 'select') selectOrganism(all()[Number(button.dataset.index)]);
      if (action === 'reanalyze') { state.source = root().querySelector('#hcSource').value; state.name = 'Texto pegado en la revisión'; }
      if (action === 'line') {
        const current = read();
        if (current.text !== state.source) throw new Error('El editor y el texto analizado difieren. Trae el circuito activo para localizar líneas.');
        global._synbioAPI.switchToEditorView();
        global._synbioState.editor.revealLineInCenter(Number(button.dataset.line)); global._synbioState.editor.setPosition({ lineNumber: Number(button.dataset.line), column: 1 });
        root().style.display = 'none'; return;
      }
      if (['apply', 'save-dossier', 'lab-run', 'simulation', 'canvas-context'].includes(action)) {
        if (action === 'lab-run' && (!state.brief.objective?.trim() || !state.brief.readout?.trim() || !state.brief.unit?.trim())) throw new Error('Define objetivo, señal y unidad antes de preparar el experimento.');
        if (action === 'simulation' && !dossier().model) throw new Error('Completa los parámetros y su fuente para explorar este sistema en Simulación.');
        state.busy = true; render();
        const passport = await saveDossier();
        state.notice = 'Dossier guardado en el circuito. Guarda el archivo BioScript para conservarlo en disco.';
        if (action === 'lab-run') {
          const experiment = await global.LabRunCenter.createExperiment({ title: `${state.org.name} · ${state.brief.objective.slice(0, 80)}`, organism: state.org.name,
            chassis: state.org.name, biosafety_level: `BSL-${state.org.bsl}`, host_context: passport, source: state.source });
          state.runId = experiment.id;
          state.notice = 'Experimento de planificación creado en Lab Run con objetivo, readout y dossier del sistema.';
        }
        if (action === 'simulation') {
          global._synbioAPI.openSidebarPanel('simulation');
          global.SimulationStudio.useHostContext(passport, state.source);
          root().style.display = 'none';
        }
        if (action === 'canvas-context') { global._synbioAPI.switchToCanvasView(); root().style.display = 'none'; }
      }
      if (action === 'open-run') { global.LabRunCenter.openCenter(state.runId); root().style.display = 'none'; return; }
      if (action === 'legacy-cockpit') { global._synbioAPI.openOrganismLegacyCockpit(state.org); root().style.display = 'none'; return; }
      if (action === 'parts') { global._synbioAPI.queryOrganismParts(state.org); root().style.display = 'none'; return; }
      const report = C.audit(state.source, state.org, state.settings);
      if (action === 'json') download('host-circuit-review.json', JSON.stringify({ at: new Date().toISOString(), source: state.source, dossier: dossier(), report }, null, 2), 'application/json');
      if (action === 'csv') {
        const quote = (v) => `"${String(v).replace(/"/g, '""')}"`;
        download('host-circuit-matrix.csv', [['organism','family','conflicts','missing','status'], ...all().map((org) => { const r = C.audit(state.source, org, org.name === state.org.name ? state.settings : {}); return [org.name, r.profile.family, r.conflicts, r.missing, r.status]; })].map((row) => row.map(quote).join(',')).join('\n'), 'text/csv');
      }
      if (action === 'evidence') { global.ProgramMapWorkbench.recordComputation({ kind: 'evidence', title: `Compatibilidad · ${state.org.name}`, detail: `${report.status}. ${report.conflicts} conflictos de arquitectura.`, payload: { organism: state.org, settings: state.settings, dossier: dossier(), source: state.source, report } }); state.notice = 'Revisión registrada en Mapa Vivo con el circuito y sus supuestos.'; }
    } catch (error) { state.error = error.message; }
    finally { state.busy = false; }
    render();
  }
  function open(org) {
    global._synbioAPI?.switchToEditorView?.();
    if (state.org) cacheDraft();
    state.org = null;
    const current = read(); state.source = current.text; state.name = current.name; state.error = state.notice = '';
    state.documentKey = current.key;
    selectOrganism(org);
    let host = root(); if (!host) {
      host = document.createElement('div'); host.id = 'hostCircuitWorkbench'; host.className = 'hc-host'; document.querySelector('.main-content').append(host);
      host.addEventListener('click', action);
      host.addEventListener('input', (e) => {
        const { dossier: group, key } = e.target.dataset;
        if (group && group !== 'settings' && group !== 'decisions') state[group][key] = e.target.value;
      });
      host.addEventListener('change', (e) => {
        if (state.busy) return;
        if (e.target.id === 'hcOrganism') selectOrganism(all()[Number(e.target.value)]);
        if (e.target.id === 'hcCompartment') state.settings.compartment = e.target.value;
        if (e.target.id === 'hcTemplate') state.settings.template = e.target.value;
        if (e.target.id === 'hcT7') state.settings.t7 = e.target.checked;
        if (e.target.id === 'hcUseModel') state.useModel = e.target.checked;
        const { dossier: group, key } = e.target.dataset;
        if (group) state[group][key] = e.target.value;
        if (e.target.tagName !== 'TEXTAREA' && (!group || group === 'decisions' || group === 'settings')) render();
      });
    }
    host.style.display = 'flex'; render();
  }
  global.HostCircuitWorkbench = { open };
})(window);
