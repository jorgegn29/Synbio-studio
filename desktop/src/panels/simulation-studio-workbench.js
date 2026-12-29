(function (global) {
  'use strict';
  const C = global.SimulationStudioCore;
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n, d = 2) => Number.isFinite(n) ? n.toFixed(d) : '—';
  const labels = { k_txn: 'Transcripción · moléculas/min', k_tln: 'Traducción · min⁻¹', d_mRNA: 'Pérdida mRNA · min⁻¹', d_protein: 'Pérdida proteína · min⁻¹', k_mat: 'Maduración · min⁻¹', molToNM: 'Conversión · nM/molécula' };
  const state = { model: { ...C.defaults }, config: C.config(), source: 'Modelo de ejemplo · parámetros ilustrativos', hostContext: null, derivedFromEditor: false, editorSourceText: '', editorFileName: '', result: null, fit: null, dataset: null, ti: 0, vi: 1, timeScale: 1, error: '', notice: '', worker: null, busy: false, history: [] };
  const isOpen = () => $('#toolPanelContainer')?.dataset.workspacePerspective === 'simulation-studio';
  function field(key, label, value, model = false) { return `<label>${esc(label)}<input data-sim-field="${key}" data-model="${model}" type="number" value="${esc(value)}" step="any"></label>`; }
  function chart(series, band, dots = [], unit = 'nM') {
    const width = 850; const height = 250;
    const xmax = state.config.horizon;
    const values = [...series.flatMap((s) => s.points.map((p) => p.value)), ...band.flatMap((p) => [p.high, p.low]), ...dots.map((p) => p.value)];
    const ymin = Math.min(0, ...values); const ymax = Math.max(1, ...values);
    const x = (t) => 55 + t / xmax * 775;
    const y = (v) => 215 - (v - ymin) / (ymax - ymin || 1) * 190;
    const path = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ');
    return `<svg class="ss-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Trayectorias temporales en ${esc(unit)}"><rect width="850" height="250" fill="#0c1724"/>
      ${[0, 1, 2, 3, 4].map((i) => `<line x1="55" x2="830" y1="${25 + i * 47.5}" y2="${25 + i * 47.5}" stroke="#2a3f55"/><text x="48" y="${29 + i * 47.5}" text-anchor="end">${fmt(ymax - (ymax - ymin) * i / 4, 1)}</text><text x="${55 + i * 193.75}" y="237">${fmt(xmax * i / 4, 0)}</text>`).join('')}
      ${band.length ? `<path d="${path(band.map((p) => ({ t: p.t, value: p.high })))} ${path([...band].reverse().map((p) => ({ t: p.t, value: p.low }))).replace(/^M/, 'L')} Z" fill="#65d9c4" opacity=".17"/>` : ''}
      ${series.map((s) => `<path d="${path(s.points)}" fill="none" stroke="${s.color}" stroke-width="2"/>`).join('')}
      ${dots.map((p) => `<circle cx="${x(p.t)}" cy="${y(p.value)}" r="3.5" fill="${p.validation ? '#ffc784' : '#afaeff'}"><title>${fmt(p.t)} min · ${fmt(p.value)} ${esc(unit)}</title></circle>`).join('')}<text x="790" y="248">min</text><text x="10" y="15">${esc(unit)}</text></svg>`;
  }
  function render() {
    if (!isOpen()) return;
    const result = state.result;
    $('#ssStatus').innerHTML = state.error ? `<p class="ss-error" role="alert">${esc(state.error)}</p>` : `<p role="status">${esc(state.busy ? 'Calculando 48 realizaciones de parámetros y escenarios…' : state.notice)}</p>`;
    $('#ssSource').textContent = state.source;
    if (state.cellforgeReference) {
      const ref = state.cellforgeReference;
      $('#ssSource').insertAdjacentHTML('beforeend', `<br><small>Referencia CellForge: ${esc(ref.model)} · ${esc(ref.objective)} = ${fmt(ref.value, 5)} ${esc(ref.unit)} · huella ${esc(ref.fingerprint)}. Las tasas temporales requieren sus propios parámetros; el flujo metabólico no se convierte automáticamente a concentración.</small>`);
    }
    $('#ssForm').innerHTML = `<fieldset ${state.busy ? 'disabled' : ''}><legend>1 · Modelo de expresión y entrada</legend><div class="ss-actions"><button data-ss="editor">Traer circuito activo</button><button data-ss="demo">Ejemplo calculable</button><button data-ss="legacy">Panel avanzado ODE / SSA / FBA</button></div>
      <details><summary>Parámetros del modelo</summary><div class="ss-fields">${Object.entries(labels).map(([key, label]) => field(key, label, state.model[key], true)).join('')}</div></details>
      <div class="ss-fields"><label>Entrada relativa<select data-sim-field="mode">${[['step', 'Escalón'], ['pulse', 'Un pulso'], ['double', 'Dos pulsos']].map(([v, label]) => `<option value="${v}" ${state.config.mode === v ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${field('horizon', 'Horizonte · min', state.config.horizon)}${field('start', 'Inicio · min', state.config.start)}${field('duration', 'Duración del pulso · min', state.config.duration)}${field('amplitude', 'Amplitud relativa', state.config.amplitude)}${field('target', 'Objetivo de proteína madura · nM', state.config.target)}${field('uncertainty', 'Variación uniforme de tasas · ± %', state.config.uncertainty)}${field('seed', 'Semilla', state.config.seed)}</div>
      <div class="ss-actions"><button class="ss-primary" data-ss="run">Simular y contrastar escenarios</button>${state.busy ? '' : '<button data-ss="synthetic">Generar CSV sintético del ejemplo</button>'}</div></fieldset>`;
    $('#ssOutput').innerHTML = result ? results(result) : `<section class="ss-card"><h2>Define una entrada. Observa su respuesta.</h2><p>Simula expresión, compara cambios de transcripción y descubre qué parámetros dominan la salida. Después importa un CSV para contrastar el modelo con tus mediciones.</p><p>Modelo de tres estados con mRNA, proteína inmadura y proteína madura. La amplitud controla la tasa de transcripción de forma relativa.</p></section>`;
    $('#ssData').innerHTML = `<fieldset ${state.busy ? 'disabled' : ''}><legend>3 · Contrastar con datos</legend><div class="ss-actions"><button data-ss="csv">Importar CSV</button><button data-ss="results-data">Traer CSV de Results</button>${state.dataset ? '<button data-ss="clear-data">Quitar datos</button>' : ''}</div><p>Una columna de tiempo y una señal numérica. El ajuste estima ganancia y fondo del instrumento sobre el 75 % inicial de tiempos. El resto se reserva para validación temporal.</p>${state.dataset ? `<p>${esc(state.dataset.name)} · ${state.dataset.rows.length} mediciones</p><div class="ss-fields">${[['ti', 'Tiempo'], ['vi', 'Señal']].map(([key, label]) => `<label>${label}<select data-data-field="${key}">${state.dataset.headers.map((h, i) => `<option value="${i}" ${state[key] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></label>`).join('')}<label>Unidad de tiempo<select data-data-field="timeScale"><option value="1" ${state.timeScale === 1 ? 'selected' : ''}>minutos</option><option value="60" ${state.timeScale === 60 ? 'selected' : ''}>horas</option><option value="0.016666666666666666" ${state.timeScale < 1 ? 'selected' : ''}>segundos</option></select></label><button data-ss="fit" ${!result ? 'disabled' : ''}>Ajustar y validar</button></div>` : ''}</fieldset>${state.fit ? fitView() : ''}`;
  }
  function results(r) {
    return `<section class="ss-card"><small>2 · RESPUESTA Y ROBUSTEZ DEL MODELO</small><div class="ss-metrics">${[[fmt(r.metrics.peak) + ' nM', 'Pico calculado'], [fmt(r.metrics.peakTime, 0) + ' min', 'Tiempo al pico'], [r.metrics.crossing === null ? 'Sin cruce' : fmt(r.metrics.crossing, 0) + ' min', 'Primer cruce del objetivo'], [fmt(r.targetFraction * 100, 0) + ' %', 'Realizaciones que alcanzan objetivo']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      ${chart(r.variants.map((v, i) => ({ points: v.series, color: ['#bbadff', '#71e3cd', '#ffbd79'][i] })), r.band)}<p>Violeta · transcripción ×0,5 &nbsp; Verde · base &nbsp; Ámbar · ×2. Banda verde P10–P90 de 48 realizaciones con tasas uniformes independientes.</p><p>La fracción representa escenarios del modelo. La banda depende de la incertidumbre declarada y de la semilla.</p></section>
      <div class="ss-columns"><section class="ss-card"><h3>Qué cambia más la respuesta</h3><p>Elasticidad del área bajo la curva ante ±10 % en cada tasa.</p>${r.sensitivity.map((s) => `<div class="ss-sensitivity"><span>${esc(labels[s.key])}</span><b>${fmt(s.elasticity)}</b><meter min="0" max="${Math.max(1, ...r.sensitivity.map((v) => Math.abs(v.elasticity)))}" value="${Math.abs(s.elasticity)}"></meter></div>`).join('')}</section>
      <section class="ss-card"><h3>Cuándo medir para examinar incertidumbre</h3><p>Momentos separados con mayor amplitud de la banda. Úsalos para revisar dónde divergen más los escenarios.</p>${r.sampling.map((p) => `<p><b>${fmt(p.t, 1)} min</b> · P10 ${fmt(p.low)} / P90 ${fmt(p.high)} nM</p>`).join('') || '<p>Sin dispersión de escenarios en esta configuración.</p>'}</section></div>
      <section class="ss-card"><h3>Conservar y compartir el cálculo</h3><div class="ss-actions"><button data-ss="export">Exportar trayectorias CSV</button><button data-ss="send-results">Abrir trayectorias en Results</button><button data-ss="evidence">Registrar evidencia en Mapa Vivo</button><button data-ss="report">Informe JSON</button></div><p>${state.history.length} ejecuciones en la sesión. Cada informe conserva parámetros, entrada, semilla y resultados.</p></section>`;
  }
  function fitView() {
    const f = state.fit;
    const r = state.result;
    return `<section class="ss-card"><h3>Predicción frente a mediciones</h3><div class="ss-metrics">${[[fmt(f.gain), 'Ganancia ajustada'], [fmt(f.offset), 'Fondo ajustado'], [fmt(f.trainRmse), 'RMSE de ajuste'], [fmt(f.validationRmse), 'RMSE reservado']].map(([v, l]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>${chart([{ color: '#70e4cb', points: r.base.map((p) => ({ t: p.t, value: f.gain * p.value + f.offset })) }], [], f.residuals, 'señal')}
      <p>Violeta · ${f.training} puntos de ajuste. Ámbar · ${f.validation} puntos reservados desde ${fmt(f.cut)} min. Las tasas cinéticas permanecen en los valores configurados.</p><h4>Residuos observados − predichos</h4>${chart([{ color: '#ffbd79', points: f.residuals.map((p) => ({ t: p.t, value: p.value - p.predicted })) }], [], [], 'residuo')}<button data-ss="residuals">Exportar residuos CSV</button></section>`;
  }
  function cancel() { state.worker?.terminate(); state.worker = null; state.busy = false; }
  function launchSnapshot() {
    try {
      return {
        source: state.source,
        model: { ...state.model },
        config: { ...state.config },
        cellforgeReference: state.cellforgeReference ? { ...state.cellforgeReference } : null,
        project: global.ResultMemory?.currentProject?.() || 'sin-proyecto',
        derivedFromEditor: !!state.derivedFromEditor,
        editorSourceText: state.derivedFromEditor ? String(state.editorSourceText || '') : '',
        editorFileName: state.derivedFromEditor ? String(state.editorFileName || '') : '',
      };
    } catch (_) {
      return {
        source: state.source,
        model: { ...(state.model || {}) },
        config: { ...(state.config || {}) },
        cellforgeReference: null,
        project: 'sin-proyecto',
        derivedFromEditor: false,
        editorSourceText: '',
        editorFileName: '',
      };
    }
  }
  function run() {
    C.validate(state);
    cancel(); state.busy = true; state.error = ''; state.notice = ''; state.result = state.fit = null;
    let snapshot;
    try {
      snapshot = launchSnapshot();
    } catch (_) {
      snapshot = {
        source: state.source,
        model: { ...(state.model || {}) },
        config: { ...(state.config || {}) },
        cellforgeReference: null,
        project: 'sin-proyecto',
        derivedFromEditor: false,
        editorSourceText: '',
        editorFileName: '',
      };
    }
    state.worker = new Worker('panels/simulation-studio-worker.js');
    state.worker.onmessage = ({ data }) => {
      state.busy = false;
      if (data.error) state.error = data.error;
      else {
        state.result = data.result;
        state.history.push({ at: new Date().toISOString(), source: snapshot.source, metrics: data.result.metrics });
        state.history = state.history.slice(-20);
        try {
          global.ResultMemory?.recordSimulationRun?.(snapshot, data.result);
        } catch (_) { /* a save failure must not break the simulation */ }
      }
      state.worker.terminate(); state.worker = null; render();
    };
    state.worker.onerror = (e) => { cancel(); state.error = e.message; render(); };
    state.worker.postMessage({ model: snapshot.model, config: snapshot.config }); render();
  }
  function csv() {
    const r = state.result;
    return ['time_min,base_mature_nM,transcription_half_nM,transcription_double_nM,p10_nM,p90_nM,input_relative', ...r.base.map((p, i) => [p.t, p.value, r.variants[0].series[i].value, r.variants[2].series[i].value, r.band[i].low, r.band[i].high, p.input].join(','))].join('\n');
  }
  function save(name, content, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  async function action(event) {
    const button = event.target.closest('[data-ss]'); if (!button) return;
    const key = button.dataset.ss;
    if (key === 'close') { hide({ restoreSurface: true }); return; }
    if (key === 'cancel') { cancel(); render(); return; }
    if (state.busy) return;
    state.error = state.notice = '';
    try {
      if (key === 'run') return run();
      if (key === 'demo') { state.model = { ...C.defaults }; state.config = C.config(); state.source = 'Ejemplo ilustrativo · parámetros configurables'; state.hostContext = null; state.derivedFromEditor = false; state.editorSourceText = ''; state.editorFileName = ''; state.result = state.fit = null; }
      if (key === 'editor') {
        const studio = global._synbioState;
        const source = studio?.activeFile?.model?.getValue?.() || studio?.editor?.getValue?.();
        const passport = global.HostSystemContext.read(source);
        if (passport?.model) {
          useHostContext(passport);
          state.derivedFromEditor = true;
          state.editorSourceText = String(source || '');
          state.editorFileName = studio?.activeFile?.name || '';
          return;
        }
        const circuit = global.SimEngine?.parseCircuit(source);
        if (!circuit) throw new Error('Abre un circuito BioScript con partes antes de traerlo.');
        const hostProfile = global.HostCircuitCore?.profile({ name: circuit.organism.replace(/_/g, ' ') });
        if (hostProfile && (hostProfile.translation !== 'bacterial' || hostProfile.family === 'cell-free')) throw new Error('El modelo agregado de SimEngine usa parámetros bacterianos. Revisa este circuito en Compatibilidad del sistema y aporta parámetros específicos para explorar otro contexto.');
        state.model = global.SimEngine.buildModel(circuit); C.validate(state);
        state.hostContext = passport;
        state.source = `${circuit.name} · parámetros estimados por SimEngine a partir de partes`;
        state.derivedFromEditor = true;
        state.editorSourceText = String(source || '');
        state.editorFileName = studio?.activeFile?.name || '';
        state.result = state.fit = null;
      }
      if (key === 'legacy') { hide(); global._synbioAPI?.openLegacySimulation?.(); return; }
      if (key === 'csv') $('#ssCsv').click();
      if (key === 'results-data') {
        const data = global.ResultsHub?.getCsvSnapshot?.();
        if (!data) throw new Error('Importa un CSV en Results primero.');
        state.dataset = { ...C.parseCsv(data.text), name: data.name, hostContext: data.hostContext, origin: data.origin }; state.fit = null; state.ti = 0; state.vi = 1;
      }
      if (key === 'clear-data') { state.dataset = state.fit = null; }
      if (key === 'fit') {
        if (state.ti === state.vi) throw new Error('Elige columnas distintas para tiempo y señal.');
        if (state.dataset.origin === 'calculated') throw new Error('Este CSV procede de un cálculo. Importa mediciones para evaluar el contraste con datos.');
        if (state.hostContext && state.dataset.hostContext && global.HostSystemContext.key(state.hostContext) !== global.HostSystemContext.key(state.dataset.hostContext)) throw new Error('El dataset pertenece a otro sistema de expresión. Revisa el dossier del modelo o la asociación del dataset en Results.');
        state.fit = C.fit(state.result, state.dataset, state.ti, state.vi, state.timeScale);
      }
      if (key === 'synthetic') {
        const series = C.trajectory(state.model, state.config).filter((_, i) => i % 12 === 0);
        save('ejemplo-SINTETICO.csv', ['time_min,synthetic_signal', ...series.map((p, i) => `${p.t},${2 * p.value + 8 + 0.5 * Math.sin(i)}`)].join('\n'));
        state.notice = 'CSV generado con señal sintética = 2 × proteína madura + 8 + 0,5 sen(i).';
      }
      if (key === 'export') save('simulation-trajectories.csv', csv(), 'text/csv');
      if (key === 'send-results') { global.ResultsHub.importCsvText('simulation-CALCULATED.csv', csv(), { hostContext: state.hostContext, origin: 'calculated' }); global._synbioAPI?.openSidebarPanel?.('results'); return; }
      if (key === 'evidence') {
        if (!global.ProgramMapWorkbench?.recordComputation) throw new Error('Mapa Vivo no está disponible en esta sesión. Puedes exportar el informe JSON.');
        global.ProgramMapWorkbench.recordComputation({ title: `Simulación · ${state.source}`, detail: `Pico ${fmt(state.result.metrics.peak)} nM · ${fmt(state.config.horizon, 0)} min. ${state.fit ? `RMSE reservado ${fmt(state.fit.validationRmse)}.` : 'Sin datos experimentales adjuntos.'}`, payload: { source: state.source, hostContext: state.hostContext, model: state.model, config: state.config, metrics: state.result.metrics, fit: state.fit } });
        state.notice = 'Cálculo registrado como nodo de simulación en Mapa Vivo.';
      }
      if (key === 'report') save('simulation-report.json', JSON.stringify({ source: state.source, hostContext: state.hostContext, cellforgeReference: state.cellforgeReference || null, result: state.result, dataset: state.dataset, fit: state.fit, history: state.history }, null, 2), 'application/json');
      if (key === 'residuals') save('simulation-residuals.csv', ['time_min,observed,predicted,residual,validation', ...state.fit.residuals.map((p) => [p.t, p.value, p.predicted, p.value - p.predicted, p.validation].join(','))].join('\n'), 'text/csv');
    } catch (error) { state.error = error.message; }
    render();
  }
  function open() {
    if (isOpen()) return true;
    const panel = $('#toolPanelContainer'); if (!panel) return false;
    ['welcomeScreen', 'editorContainer', 'circuitCanvasContainer'].forEach((id) => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
    panel.dataset.workspacePerspective = 'simulation-studio'; panel.classList.add('ss-host'); panel.style.display = 'flex';
    panel.innerHTML = `<div class="ss-shell"><header class="ss-header"><div><small>SYNBIO STUDIO / MODELOS Y DATOS</small><h2>Simulation Studio</h2></div><div class="ss-actions"><button data-ss="cancel">Cancelar cálculo</button><button data-ss="close" aria-label="Cerrar simulación">×</button></div></header><main class="ss-body"><section class="ss-hero"><small>DE UNA ENTRADA A UNA RESPUESTA COMPROBABLE</small><h1>Simula. Contrasta. Decide qué medir.</h1><p id="ssSource"></p></section><div id="ssStatus" aria-live="polite"></div><div id="ssForm"></div><div id="ssOutput"></div><div id="ssData"></div><details class="ss-card"><summary>Ecuaciones y alcance</summary><p>dm/dt = k_txn × entrada − d_mRNA × m; di/dt = k_tln × m − (d_protein + k_mat) × i; dp/dt = k_mat × i − d_protein × p. Estados iniciales a cero. Salida de proteína madura en nM.</p><p>Integración RK4 con pasos divididos en los cambios de entrada. Incertidumbre paramétrica uniforme e independiente. Sensibilidad local del área bajo la curva. El modelo describe una unidad de expresión agregada.</p></details></main><input id="ssCsv" type="file" accept=".csv,.txt" hidden></div>`;
    $('.ss-shell').addEventListener('click', action);
    $('.ss-shell').addEventListener('change', (e) => {
      if (state.busy) return;
      const t = e.target;
      if (t.dataset.simField) { const key = t.dataset.simField; (t.dataset.model === 'true' ? state.model : state.config)[key] = key === 'mode' ? t.value : Number(t.value); state.result = state.fit = null; render(); }
      if (t.dataset.dataField) { state[t.dataset.dataField] = Number(t.value); state.fit = null; render(); }
    });
    $('#ssCsv').addEventListener('change', async (e) => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      try { if (file.size > 2e6) throw new Error('El CSV supera 2 MB.'); state.dataset = { ...C.parseCsv(await file.text()), name: file.name }; state.ti = 0; state.vi = 1; state.fit = null; state.error = ''; } catch (error) { state.error = error.message; } render();
    });
    render(); return true;
  }
  function hide({ restoreSurface = false } = {}) {
    if (!isOpen()) return false;
    const panel = $('#toolPanelContainer'); delete panel.dataset.workspacePerspective; panel.classList.remove('ss-host'); panel.style.display = 'none'; panel.replaceChildren();
    if (restoreSurface) global._synbioAPI?.switchToEditorView?.();
    return true;
  }
  function useHostContext(input) {
    if (state.busy) throw new Error('Espera a que termine el cálculo de Simulación.');
    const passport = global.HostSystemContext.normalize(input);
    if (!passport.model) throw new Error('El dossier no contiene parámetros propios del sistema.');
    if (passport.settings.template === 'rna' && global.HostCircuitCore.profile(passport.organism).family === 'cell-free') throw new Error('El modelo agregado actual describe transcripción y traducción de ADN. La plantilla de RNA puede organizarse en Lab Run y Results; su simulación requiere otro modelo.');
    const model = { ...passport.model, flPerNM: 1 };
    C.validate({ model, config: state.config });
    state.model = model; state.hostContext = passport; state.result = state.fit = null;
    state.derivedFromEditor = false; state.editorSourceText = ''; state.editorFileName = '';
    state.source = `${passport.organism.name} · parámetros declarados · ${passport.model.evidence}`;
    state.error = ''; state.notice = 'Modelo agregado cargado con parámetros del dossier. Revisa las hipótesis y el horizonte antes de simular.';
    render();
  }
  global.SimulationStudio = { open, hide, isOpen, useHostContext,
    getCellForgeContext: () => ({ source: state.source, model: { ...state.model }, config: { ...state.config }, metrics: state.result ? { ...state.result.metrics } : null }),
    getMemorySnapshot: () => ({
      available: true,
      source: state.source,
      model: { ...state.model },
      config: { ...state.config },
      cellforgeReference: state.cellforgeReference ? { ...state.cellforgeReference } : null,
    }),
    useCellForgeReference(record) {
      if (state.busy) throw new Error('Espera a que termine el cálculo de Simulación.');
      if (!record?.snapshot?.model || record.result?.base?.status !== 'optimal') throw new Error('Se necesita una ejecución óptima de CellForge.');
      state.cellforgeReference = { model: record.snapshot.model.name, objective: record.snapshot.config.objective, unit: global.CellForgeCore.fluxUnit(record.snapshot.model, record.snapshot.config.objective), value: record.result.base.objective, fingerprint: record.fingerprint };
      render();
    },
  };
})(window);
