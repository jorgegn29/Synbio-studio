(function (global) {
  'use strict';

  const Core = global.ConstructForensicsCore;
  const KEY = 'construct-forensics';
  const MAX_FILE = 4 * 1024 * 1024;
  const $ = (selector, root = document) => root.querySelector(selector);
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const bp = (value) => Number(value).toLocaleString('es-ES');
  const pct = (value) => value == null ? '—' : `${(value * 100).toFixed(1)} %`;
  const TAGS = {
    match: ['Coincidencia exacta', 'good'], alternate: ['Coincide con otra referencia', 'bad'],
    indistinguishable: ['Referencias indistinguibles', 'warn'], review: ['Revisar diferencias', 'warn'],
    low: ['Evidencia insuficiente', 'warn'], partial: ['Lectura parcial', 'info'], unassigned: ['Sin diseño asignado', 'info'],
  };
  const TYPES = {
    substitution: ['Sustitución', '#f4b669'], insertion: ['Inserción', '#8bbdff'], deletion: ['Deleción', '#ff8d9c'],
    inversion: ['Inversión candidata', '#dc9bfc'], duplicate: ['Duplicación candidata', '#ffab7d'], reorder: ['Bloque fuera de orden', '#f5d17d'],
    unresolved: ['Tramo sin resolver', '#a1a9b8'], ambiguous: ['Bases ambiguas', '#aebdfc'], divergent: ['Tramo divergente', '#ff8d9c'],
  };
  const FEATURE = { identical: ['Secuencia conservada', 'good'], changed: ['Diferencias asociadas', 'bad'], uncertain: ['Sin confirmar', 'warn'] };
  const blank = () => Core.project({ format: 'synbio-construct-forensics', version: 1, name: 'Nuevo expediente', references: [], samples: [] });
  const state = {
    data: blank(), rows: null, detail: null, tab: 'intake', sample: 0, reference: 0, event: -1, feature: -1,
    zoom: 1, centerR: 0.5, centerQ: 0.5, filter: 'all', eventFilter: 'all', page: 0,
    paste: '', pasteRole: 'references', busy: false, worker: null, id: 0, progress: null, error: '', notice: '',
  };
  const pane = () => $('#toolPanelContainer');
  const isOpen = () => pane()?.dataset.workspacePerspective === KEY;
  const selectedSample = () => state.data.samples[state.sample];
  const selectedRef = () => state.data.references[state.reference];
  const tag = ([name, tone]) => `<span class="cf-tag cf-${tone}">${escape(name)}</span>`;
  const option = (value, label, selected) => `<option value="${value}" ${selected ? 'selected' : ''}>${escape(label)}</option>`;

  function resetResults() {
    state.rows = state.detail = null;
    state.sample = state.reference = 0;
    state.filter = state.eventFilter = 'all';
    state.event = state.feature = -1;
    state.page = 0;
  }

  function load(data) {
    state.data = Core.project(data);
    resetResults();
    state.tab = 'intake';
    state.paste = '';
    state.error = state.notice = '';
  }

  function runWorker(action, payload, highlight = -1) {
    if (!state.worker) state.worker = new Worker('panels/construct-forensics-worker.js');
    const id = ++state.id;
    state.busy = true;
    state.progress = action === 'run' ? { done: 0, total: state.data.samples.length } : null;
    state.error = state.notice = '';
    state.worker.onmessage = ({ data }) => {
      if (data.id !== state.id) return;
      if (data.progress) { state.progress = data.progress; renderStatus(); return; }
      state.busy = false;
      state.progress = null;
      if (data.error) state.error = data.error;
      if (data.rows) {
        state.rows = data.rows;
        state.tab = 'cohort';
        state.notice = `${data.rows.length * state.data.references.length} comparaciones calculadas localmente.`;
      }
      if (data.detail) {
        state.detail = data.detail;
        if (data.detail.events[highlight]) {
          setEvent(highlight);
          state.page = Math.floor(highlight / 30);
        }
      }
      render();
    };
    state.worker.onerror = (error) => {
      cancel(false);
      state.error = error.message || 'El motor de alineación no pudo iniciarse.';
      render();
    };
    state.worker.postMessage({ id, action, payload });
    render();
  }

  function cancel(showMessage = true) {
    state.worker?.terminate();
    state.worker = null;
    state.id++;
    state.busy = false;
    state.progress = null;
    if (showMessage) state.notice = 'Cálculo cancelado.';
  }

  function openDetail(sample, reference, highlight = -1) {
    if (state.busy || !state.rows?.[sample]?.cells[reference]) return;
    state.sample = sample;
    state.reference = reference;
    state.tab = 'inspect';
    state.detail = null;
    state.event = state.feature = -1;
    state.page = 0;
    state.eventFilter = 'all';
    state.zoom = 1;
    state.centerR = state.centerQ = 0.5;
    runWorker('detail', { reference: selectedRef(), sample: selectedSample() }, highlight);
  }

  function add(role, records) {
    const limit = role === 'references' ? Core.MAX_REFERENCES : Core.MAX_SAMPLES;
    if (state.data[role].length + records.length > limit) throw new Error(`Este expediente admite hasta ${limit} ${role === 'references' ? 'referencias' : 'muestras'}.`);
    state.data[role].push(...records.map((record) => role === 'references' ? record : { ...record, expected: null, partial: record.partial === true }));
    resetResults();
    state.tab = 'intake';
    state.notice = `${records.length} ${records.length === 1 ? 'registro importado' : 'registros importados'}.`;
  }

  async function readFiles(role, files) {
    if (state.busy || !files.length) return;
    state.busy = true;
    state.error = state.notice = '';
    render();
    try {
      if (files.length > Core.MAX_SAMPLES || files.some((file) => file.size > MAX_FILE)) throw new Error('Se admiten hasta 24 archivos por importación de 4 MiB cada uno.');
      if (role === 'project') {
        load(JSON.parse(await files[0].text()));
        state.notice = 'Expediente abierto. Puedes volver a ejecutar la auditoría con las entradas guardadas.';
      } else {
        const records = [];
        for (const file of files) {
          if (/\.ab1$/i.test(file.name)) {
            if (role !== 'samples') throw new Error('AB1 se admite como evidencia parcial de una muestra.');
            const trace = global.InstrumentImportEngine?.parseAb1ArrayBuffer(await file.arrayBuffer());
            if (!trace?.sequence) throw new Error(`${file.name} no contiene llamadas de bases Sanger.`);
            records.push({ ...Core.normalize({ name: file.name, source: `${file.name} · Llamadas Sanger AB1`, sequence: trace.sequence.replace(/\0/g, '') }), partial: true });
          } else records.push(...Core.parse(await file.text(), file.name));
        }
        add(role, records);
      }
    } catch (error) { state.error = error.message; }
    finally { state.busy = false; render(); }
  }

  function remove(role, index) {
    state.data[role].splice(index, 1);
    if (role === 'references') {
      for (const sample of state.data.samples) {
        if (sample.expected === index) sample.expected = null;
        else if (sample.expected > index) sample.expected--;
      }
    }
    resetResults();
  }

  function navigation() {
    const tabs = [['intake', '01', 'Expediente'], ['cohort', '02', 'Matriz del lote'], ['inspect', '03', 'Banco forense'], ['patterns', '04', 'Huella del lote']];
    return tabs.map(([id, number, label]) => `<button data-cf="tab" data-value="${id}" aria-current="${state.tab === id ? 'page' : 'false'}" ${id !== 'intake' && !state.rows ? 'disabled' : ''}><span>${number}</span>${label}</button>`).join('');
  }

  function intake() {
    const refs = state.data.references;
    const samples = state.data.samples;
    const refsHtml = refs.map((ref, i) => `<li><div><strong>${escape(ref.name)}</strong><small>${bp(ref.sequence.length)} bp · ${ref.features.length} anotaciones${ref.skipped ? ` · ${ref.skipped} sin interpretar` : ''} · ${escape(ref.source)}</small></div><label><span>Topología</span><select data-field="topology" data-index="${i}">${option('circular', 'Circular', ref.topology === 'circular')}${option('linear', 'Lineal', ref.topology === 'linear')}</select></label><button data-cf="remove" data-value="references" data-index="${i}" aria-label="Quitar referencia ${i + 1}">×</button></li>`).join('');
    const samplesHtml = samples.map((sample, i) => `<li><div><strong>${escape(sample.name)}</strong><small>${bp(sample.sequence.length)} bp · ${escape(sample.source)}</small></div><label><span>Diseño esperado</span><select data-field="expected" data-index="${i}">${option('', 'Sin asignar', sample.expected == null)}${refs.map((ref, r) => option(r, ref.name, sample.expected === r)).join('')}</select></label><label class="cf-check"><input type="checkbox" data-field="partial" data-index="${i}" ${sample.partial ? 'checked' : ''} ${sample.source.endsWith(' · Llamadas Sanger AB1') ? 'disabled' : ''}> Parcial</label><button data-cf="remove" data-value="samples" data-index="${i}" aria-label="Quitar muestra ${i + 1}">×</button></li>`).join('');
    return `<div class="cf-intake-title"><label><span>Nombre del expediente</span><input data-field="name" value="${escape(state.data.name)}" maxlength="140"></label><div class="cf-actions"><button data-cf="run" class="cf-primary" ${!refs.length || !samples.length || state.busy ? 'disabled' : ''}>Auditar ${refs.length * samples.length || ''} comparaciones →</button></div></div>
      <div class="cf-intake-grid">
        <section class="cf-card"><div class="cf-card-head"><div><small>LO QUE QUERÍAS CONSTRUIR</small><h3>Referencias <span>${refs.length}/${Core.MAX_REFERENCES}</span></h3></div><button data-cf="file" data-value="references">＋ Añadir</button></div><ul class="cf-records">${refsHtml || '<li class="cf-empty">Añade un diseño en GenBank, FASTA o ADN de texto.</li>'}</ul></section>
        <section class="cf-card"><div class="cf-card-head"><div><small>LO QUE SE SECUENCIÓ</small><h3>Muestras <span>${samples.length}/${Core.MAX_SAMPLES}</span></h3></div><button data-cf="file" data-value="samples">＋ Añadir</button></div><ul class="cf-records">${samplesHtml || '<li class="cf-empty">Importa consensos, ensamblajes o lecturas parciales AB1.</li>'}</ul>
          ${refs.length && samples.length ? `<div class="cf-inline"><label><span>Asignar diseño a muestras sin referencia</span><select data-field="assign-all">${option('', 'Elegir referencia', true)}${refs.map((ref, i) => option(i, ref.name, false)).join('')}</select></label></div>` : ''}</section>
      </div>
      <details class="cf-card cf-paste" ${state.paste ? 'open' : ''}><summary>Pegar secuencias o usar el archivo activo del editor</summary><div class="cf-actions"><label><span>Añadir como</span><select data-field="paste-role">${option('references', 'Referencia', state.pasteRole === 'references')}${option('samples', 'Muestra', state.pasteRole === 'samples')}</select></label><button data-cf="editor">Usar archivo activo</button><button data-cf="paste">Importar texto</button></div><textarea id="cfPaste" aria-label="Secuencias para importar" placeholder="Pega ADN, FASTA con varios registros o GenBank" spellcheck="false">${escape(state.paste)}</textarea></details>
      <p class="cf-note">Usa secuencias de ADN de 80–50.000 bp. FASTA y ADN de texto se tratan como circulares por defecto; puedes cambiar la topología de cada referencia. Marca las muestras que cubran solo un fragmento. La auditoría trabaja con consensos o bases llamadas en AB1.</p>`;
  }

  function cohort() {
    const { rows } = state;
    const refs = state.data.references;
    const totals = rows.reduce((acc, row) => ({ ...acc, [row.verdict]: (acc[row.verdict] || 0) + 1 }), {});
    const visible = rows.map((row, i) => [row, i]).filter(([row]) => state.filter === 'all' || row.verdict === state.filter);
    const columns = refs.map((ref, i) => `<th scope="col" title="${escape(ref.name)}"><b>R${i + 1}</b><span>${escape(ref.name)}</span></th>`).join('');
    const table = visible.map(([row, s]) => {
      const sample = state.data.samples[s];
      const expected = sample.expected;
      const cells = row.cells.map((cell, r) => `<td><button class="cf-cell ${cell.exact ? 'cf-cell-exact' : cell.coverage < 0.8 ? 'cf-cell-low' : ''} ${r === expected ? 'cf-cell-expected' : ''}" data-cf="inspect" data-index="${s}" data-value="${r}" aria-label="Inspeccionar ${escape(sample.name)} frente a ${escape(refs[r].name)}"><strong>${cell.exact ? 'Exacta' : pct(cell.coverage)}</strong><small>${cell.exact ? sample.partial ? 'marcada parcial' : 'secuencia' : 'cobertura'}</small></button></td>`).join('');
      return `<tr><th scope="row"><strong>${escape(sample.name)}</strong><small>${bp(sample.sequence.length)} bp · ${expected === null ? 'sin asignar' : `esperada R${expected + 1}`}</small></th><td>${tag(TAGS[row.verdict])}${row.verdict === 'alternate' ? `<small>Coincidencia exacta con R${row.exact[0] + 1}</small>` : ''}</td>${cells}</tr>`;
    }).join('');
    return `<div class="cf-metrics">
        <article><small>MUESTRAS AUDITADAS</small><strong>${rows.length}</strong><span>${refs.length} referencias cruzadas</span></article>
        <article class="cf-metric-good"><small>COINCIDEN CON EL DISEÑO</small><strong>${totals.match || 0}</strong><span>Una referencia exacta asignada</span></article>
        <article class="cf-metric-bad"><small>COINCIDEN CON OTRO DISEÑO</small><strong>${totals.alternate || 0}</strong><span>Discrepancias de identidad</span></article>
        <article><small>REQUIEREN REVISIÓN</small><strong>${rows.length - (totals.match || 0) - (totals.alternate || 0)}</strong><span>Variación, muestras parciales o incertidumbre</span></article>
      </div>
      <section class="cf-card"><div class="cf-card-head"><div><small>COINCIDENCIAS CRUZADAS</small><h3>Matriz de identidad</h3><p>Selecciona cualquier cruce para inspeccionar su evidencia. El borde marca el diseño esperado.</p></div><div class="cf-actions"><label><span>Veredictos</span><select data-field="filter">${option('all', 'Todos', state.filter === 'all')}${Object.entries(TAGS).filter(([id]) => totals[id]).map(([id, [name]]) => option(id, name, state.filter === id)).join('')}</select></label><button data-cf="csv">Exportar matriz CSV</button></div></div>
        <div class="cf-table-wrap"><table><thead><tr><th scope="col">Muestra</th><th scope="col">Veredicto</th>${columns}</tr></thead><tbody>${table || `<tr><td colspan="${2 + refs.length}">No hay muestras con ese filtro.</td></tr>`}</tbody></table></div></section>
      <p class="cf-note">El veredicto se limita a las secuencias entregadas. Una coincidencia exacta no acredita la identidad del tubo, la función del constructo ni la calidad de las lecturas originales.</p>`;
  }

  function patterns() {
    const groups = new Map();
    state.rows.forEach((row, sample) => {
      const reference = state.data.samples[sample].expected;
      for (const variant of row.variants) {
        const { position, type, before, after, index } = variant;
        const key = JSON.stringify([reference, position, type, before, after]);
        if (!groups.has(key)) groups.set(key, { reference, position, type, before, after, matches: new Map() });
        groups.get(key).matches.set(sample, index);
      }
    });
    const recurring = [...groups.values()].filter((item) => item.matches.size > 1)
      .sort((a, b) => b.matches.size - a.matches.size || a.reference - b.reference || a.position - b.position);
    const text = recurring.slice(0, 300).map(({ reference, position, type, before, after, matches }) => {
      const ref = state.data.references[reference];
      const location = coordinates(position, before.length, 0, ref.sequence.length, 1, ref.topology === 'circular');
      const links = [...matches].map(([sample, index]) => `<button data-cf="pattern" data-index="${sample}" data-value="${reference}" data-event="${index}">${escape(state.data.samples[sample].name)}</button>`).join('');
      return `<tr><th scope="row">${escape(ref.name)}<small>${escape(TYPES[type][0])}</small></th><td>${location}</td><td class="cf-allele"><code>${escape(before || '—')}</code> → <code>${escape(after || '—')}</code></td><td><div class="cf-actions">${links}</div></td></tr>`;
    }).join('');
    return `<section class="cf-card"><div class="cf-card-head"><div><small>PATRONES ENTRE MUESTRAS</small><h3>Variantes compartidas <span>${recurring.length}</span></h3><p>Busca la misma diferencia, con las mismas bases y coordenadas, en dos o más muestras asignadas al mismo diseño.</p></div></div><div class="cf-table-wrap"><table><thead><tr><th scope="col">Diseño</th><th scope="col">Coordenadas</th><th scope="col">Referencia → muestra</th><th scope="col">Muestras con la misma llamada</th></tr></thead><tbody>${text || '<tr><td colspan="4">No se encontraron cambios pequeños recurrentes en este lote.</td></tr>'}</tbody></table></div></section>
      <p class="cf-note">Se muestran hasta 300 patrones. Las variantes compartidas justifican revisar las muestras juntas. Los indels en secuencias repetidas pueden tener representaciones equivalentes y quedar en grupos separados.</p>`;
  }

  function rangeAt(size, center, zoom) {
    const width = Math.min(size, Math.max(60, size / zoom));
    const start = Math.max(0, Math.min(size - width, size * center - width / 2));
    return { start, end: start + width, x: (at) => 32 + (at - start) * 936 / width };
  }

  function mapView(detail) {
    const { referenceLength: nr, sampleLength: nq } = detail;
    const r = rangeAt(nr, state.centerR, state.zoom);
    const q = rangeAt(nq, state.centerQ, state.zoom);
    const inView = (axis, at, len) => at + len >= axis.start && at <= axis.end;
    const rect = (axis, at, len, y, fill, height = 12) => {
      if (!inView(axis, at, len)) return '';
      const start = axis.x(Math.max(axis.start, at));
      const end = axis.x(Math.min(axis.end, at + len));
      return `<rect x="${start}" y="${y}" width="${Math.max(2, end - start)}" height="${height}" rx="2" fill="${fill}"/>`;
    };
    const ribbons = detail.confirmed.filter((block) => block.len >= (state.zoom > 1 ? 5 : 20) && (inView(r, block.r, block.len) || inView(q, block.q, block.len))).slice(0, 600).map((block) => `<path d="M${r.x(block.r)},61 L${r.x(block.r + block.len)},61 L${q.x(block.q + block.len)},124 L${q.x(block.q)},124 Z" fill="#6ae5ce" fill-opacity=".16"/>`).join('');
    const marks = detail.events.map((event, i) => {
      const color = TYPES[event.type][1];
      const chosen = state.event === i;
      const reverse = event.strand === -1;
      const links = event.strand && inView(r, event.r, event.rn) && inView(q, event.q, event.qn)
        ? `<path d="M${r.x(event.r)},62 L${r.x(event.r + event.rn)},62 L${q.x(event.q + (reverse ? 0 : event.qn))},124 L${q.x(event.q + (reverse ? event.qn : 0))},124 Z" fill="${color}" fill-opacity="${chosen ? '.55' : '.29'}"/>` : '';
      return `${links}${rect(r, event.r, event.rn, 46, color, chosen ? 19 : 12)}${rect(q, event.q, event.qn, 127, color, chosen ? 19 : 12)}`;
    }).join('');
    const featureMarks = detail.features.flatMap((feature, i) => feature.segments.flatMap(([a, b]) => Core.spans(a, b - a, -detail.rCut, nr).map(([start, end]) =>
      rect(r, start, end - start, 30, state.feature === i ? '#fcde99' : '#7c97ae', 6)))).join('');
    const coordinate = (at, cut, size, strand) => {
      const i = Core.mod(Math.min(size - 1, Math.floor(at)) + cut, size);
      return bp(strand === -1 ? size - i : i + 1);
    };
    const ticks = Array.from({ length: 7 }, (_, i) => {
      const x = 32 + 936 * i / 6;
      const ra = r.start + (r.end - r.start - 1) * i / 6;
      const qa = q.start + (q.end - q.start - 1) * i / 6;
      return `<line x1="${x}" y1="47" x2="${x}" y2="139" stroke="#506479" stroke-opacity=".3" stroke-dasharray="2 5"/><text x="${x}" y="22">${coordinate(ra, detail.rCut, nr, 1)}</text><text x="${x}" y="164">${coordinate(qa, detail.qCut, nq, detail.strand)}</text>`;
    }).join('');
    return `<div class="cf-map"><svg viewBox="0 0 1000 177" role="img" aria-label="Mapa de correspondencia entre referencia y muestra. Las posiciones corresponden a los archivos originales."><defs><clipPath id="cfMapClip"><rect x="32" width="936" height="151"/></clipPath></defs>
      ${ticks}<g clip-path="url(#cfMapClip)"><rect x="32" y="46" width="936" height="12" rx="4" fill="#375563"/><rect x="32" y="127" width="936" height="12" rx="4" fill="#375563"/>${ribbons}${featureMarks}${marks}</g></svg></div>`;
  }

  function coordinates(at, length, cut, size, strand, circular) {
    if (!length) {
      const boundary = circular || cut ? Core.mod(at + cut, size) : at;
      const oriented = strand === -1 ? size - boundary : boundary;
      if (circular && (oriented === 0 || oriented === size)) return `entre ${bp(size)} y 1`;
      if (oriented === 0) return 'antes de 1';
      if (oriented === size) return `después de ${bp(size)}`;
      return `entre ${bp(oriented)} y ${bp(oriented + 1)}`;
    }
    return Core.spans(at, length, cut, size, strand).map(([a, b]) => a + 1 === b ? bp(b) : `${bp(a + 1)}–${bp(b)}`).join(' / ');
  }

  function eventCoords(event, detail) {
    const circular = selectedRef().topology === 'circular';
    return [coordinates(event.r, event.rn, detail.rCut, detail.referenceLength, 1, circular),
      coordinates(event.q, event.qn, detail.qCut, detail.sampleLength, detail.strand, circular && !selectedSample().partial)];
  }

  function sequenceAt(sequence, at, cut, len) {
    const offset = Core.mod(at + cut, sequence.length);
    return (sequence + sequence).slice(offset, offset + Math.min(64, len));
  }

  function finding(detail) {
    const event = detail.events[state.event];
    if (!event) return '<p class="cf-note">Selecciona un hallazgo para ver sus coordenadas y sus bases.</p>';
    const [refPosition, samplePosition] = eventCoords(event, detail);
    const query = detail.strand === -1 ? Core.reverse(selectedSample().sequence) : selectedSample().sequence;
    const refBases = sequenceAt(selectedRef().sequence, event.r, detail.rCut, event.rn);
    const sampleBases = sequenceAt(query, event.q, detail.qCut, event.qn);
    const bases = (sequence, length) => sequence ? escape(sequence) + (length > 64 ? '…' : '') : '—';
    return `<div class="cf-finding"><div><span>${escape(TYPES[event.type][0])}</span><strong>${event.rn} bp → ${event.qn} bp</strong></div><p>${escape(event.reason || (event.strand ? 'Bloque exacto fuera de la cadena principal. El tipo de cambio es una hipótesis de alineación.' : 'Diferencia localizada entre anclas coincidentes.'))}</p>
      <dl><dt>Referencia · ${refPosition}</dt><dd><code>${bases(refBases, event.rn)}</code></dd><dt>Muestra orientada · ${samplePosition}</dt><dd><code>${bases(sampleBases, event.qn)}</code></dd></dl></div>`;
  }

  function inspect() {
    const selectors = `<div class="cf-inspect-select"><label><span>Muestra observada</span><select data-field="inspect-sample">${state.data.samples.map((item, i) => option(i, item.name, i === state.sample)).join('')}</select></label><label><span>Comparar con referencia</span><select data-field="inspect-reference">${state.data.references.map((item, i) => option(i, item.name, i === state.reference)).join('')}</select></label></div>`;
    const detail = state.detail;
    if (!detail) return `${selectors}<p class="cf-note">${state.busy ? 'Localizando anclas y reconstruyendo los intervalos…' : 'Selecciona un cruce de la matriz para ver su evidencia.'}</p>`;
    const matching = detail.events.map((event, i) => [event, i]).filter(([event, i]) => (state.eventFilter === 'all' || event.type === state.eventFilter) && (state.feature < 0 || detail.features[state.feature].linked.includes(i)));
    const pageCount = Math.max(1, Math.ceil(matching.length / 30));
    const items = matching.slice(state.page * 30, (state.page + 1) * 30).map(([event, i]) => {
      const [ref, query] = eventCoords(event, detail);
      return `<button class="cf-event" data-cf="event" data-index="${i}" aria-pressed="${i === state.event}"><i style="--cf-event:${TYPES[event.type][1]}"></i><strong>${escape(TYPES[event.type][0])}</strong><span>R ${ref} · M ${query}</span></button>`;
    }).join('');
    const features = detail.features.map((feature, i) => `<button class="cf-feature" data-cf="feature" data-index="${i}" aria-pressed="${i === state.feature}"><div><strong>${escape(feature.name)}</strong><small>${escape(feature.type)} · ${feature.strand === -1 ? '−' : '+'} · ${feature.segments.map(([a, b]) => `${bp(a + 1)}–${bp(b)}`).join(' / ')}</small></div>${tag(FEATURE[feature.status])}</button>`).join('');
    return `${selectors}<section class="cf-card cf-alignment"><div class="cf-card-head"><div><small>EVIDENCIA POR COORDENADA</small><h3>Mapa de reconstrucción</h3><p>${detail.exact ? 'Secuencias idénticas después de normalizar la representación.' : 'Los puentes unen bloques idénticos; los colores marcan diferencias o intervalos sin resolver.'}</p></div><div class="cf-actions"><label><span>Zoom</span><select data-field="zoom">${[1, 2, 4, 8, 16, 32].map((x) => option(x, `${x}×`, state.zoom === x)).join('')}</select></label><button data-cf="pan" data-value="-1" ${state.zoom === 1 ? 'disabled' : ''} aria-label="Desplazar mapa a la izquierda">←</button><button data-cf="pan" data-value="1" ${state.zoom === 1 ? 'disabled' : ''} aria-label="Desplazar mapa a la derecha">→</button><button data-cf="reset-map">Vista completa</button></div></div>
      <div class="cf-track-label"><span>R · ${escape(selectedRef().name)}</span><span>${selectedRef().topology === 'circular' ? 'CIRCULAR' : 'LINEAL'}</span></div>${mapView(detail)}<div class="cf-track-label"><span>M · ${escape(selectedSample().name)}</span><span>${detail.strand === -1 ? 'COMPLEMENTO INVERSO' : 'HEBRA DIRECTA'}</span></div>
      <div class="cf-map-meta"><span><b>${pct(detail.coverage)}</b> cobertura comparable de referencia</span><span><b>${pct(detail.identity)}</b> identidad en columnas comparables</span><span><b>${bp(detail.events.length)}</b> hallazgos</span><span><b>${bp(detail.rCut + 1)}</b> origen de análisis en R</span></div></section>
      <div class="cf-inspect-grid"><section class="cf-card"><div class="cf-card-head"><div><small>CAMBIOS Y TRAMOS NO RESUELTOS</small><h3>Hallazgos</h3></div><label><span>Tipo</span><select data-field="event-filter">${option('all', 'Todos', state.eventFilter === 'all')}${Object.entries(TYPES).filter(([id]) => detail.events.some((event) => event.type === id)).map(([id, [name]]) => option(id, name, state.eventFilter === id)).join('')}</select></label></div>
        ${state.feature >= 0 ? '<button class="cf-small" data-cf="feature" data-index="-1">× Quitar filtro por región</button>' : ''}<div class="cf-event-list">${items || '<p class="cf-note">No hay hallazgos en la selección.</p>'}</div>
        ${pageCount > 1 ? `<div class="cf-actions cf-pagination"><button data-cf="page" data-value="-1" ${state.page === 0 ? 'disabled' : ''}>Anterior</button><span>${state.page + 1}/${pageCount}</span><button data-cf="page" data-value="1" ${state.page + 1 === pageCount ? 'disabled' : ''}>Siguiente</button></div>` : ''}${finding(detail)}</section>
        <section class="cf-card"><div class="cf-card-head"><div><small>IMPACTO SOBRE EL DISEÑO</small><h3>Regiones anotadas</h3></div></div><div class="cf-event-list">${features || '<p class="cf-note">Importa una referencia GenBank con anotaciones para verificar regiones concretas.</p>'}</div>${selectedRef().skipped ? `<p class="cf-note">${selectedRef().skipped} ubicaciones GenBank sin interpretar.</p>` : ''}
        <div class="cf-report"><small>PAQUETE DE EVIDENCIA</small><h4>Conservar este cruce</h4><div class="cf-actions"><button data-cf="report">Informe JSON y huellas SHA-256</button><button data-cf="events-csv">Hallazgos CSV</button><button data-cf="fasta">Muestra FASTA</button></div></div></section></div>`;
  }

  function renderStatus() {
    if (!isOpen()) return;
    const node = $('#cfStatus');
    if (state.progress) {
      const { done, total } = state.progress;
      node.innerHTML = `<div class="cf-alert"><progress value="${done}" max="${total}" aria-label="Muestras auditadas"></progress><span>${done}/${total} muestras auditadas</span><button data-cf="cancel">Cancelar</button></div>`;
    } else {
      node.innerHTML = state.error ? `<div class="cf-alert cf-alert-error" role="alert">${escape(state.error)}</div>` : state.notice ? `<div class="cf-alert">${escape(state.notice)}</div>` : '';
    }
  }

  function render() {
    if (!isOpen()) return;
    $('#cfNav').innerHTML = navigation();
    $('#cfDemoMark').hidden = !state.data.demo;
    $('.cf-hero', pane()).hidden = state.tab !== 'intake';
    $('#cfRunContext').hidden = state.tab === 'intake';
    $('#cfRunContext').textContent = `${state.data.name}${state.data.demo ? ' · Datos sintéticos de demostración' : ''}`;
    const surfaces = { intake, cohort, inspect, patterns };
    $('#cfData').innerHTML = surfaces[state.tab]();
    renderStatus();
  }

  function download(suffix, data, type = 'text/plain', projectName = state.data.name) {
    const url = URL.createObjectURL(new Blob([data], { type: `${type};charset=utf-8` }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.replace(/[^\w.-]+/g, '-').slice(0, 50) || 'expediente'}-${suffix}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csv(rows) {
    return rows.map((row) => row.map((value) => {
      const cell = String(value ?? '');
      const safe = typeof value === 'string' && /^\s*[=+@-]/.test(cell) ? `'${cell}` : cell;
      return `"${safe.replace(/"/g, '""')}"`;
    }).join(',')).join('\r\n');
  }

  async function fingerprint(sequence) {
    const hash = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(sequence));
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  async function exportReport() {
    const detail = state.detail;
    const reference = selectedRef();
    const sample = selectedSample();
    const verdict = state.rows[state.sample].verdict;
    const dossier = state.data.name;
    const demo = state.data.demo;
    const findings = detail.events.map((event) => ({ type: event.type, coordinates: eventCoords(event, detail), referenceBp: event.rn, sampleBp: event.qn, reason: event.reason }));
    const files = await Promise.all([reference, sample].map(async (item) => ({ name: item.name, source: item.source,
      size: item.sequence.length, sequenceSha256: await fingerprint(item.sequence) })));
    download('evidencia.json', JSON.stringify({ dossier, demo, engine: Core.VERSION, exportedAt: new Date().toISOString(),
      coordinateSystem: '1-based inclusive, original file coordinates. SHA-256 over uppercase DNA sequence without whitespace.',
      reference: { ...files[0], topology: reference.topology }, sample: { ...files[1], partial: sample.partial }, lotVerdict: verdict,
      exact: detail.exact, strand: detail.strand, referenceCut0: detail.rCut, orientedSampleCut0: detail.qCut,
      coverage: detail.coverage, comparableIdentity: detail.identity, findings, features: detail.features.map(({ segments, ...feature }) =>
        ({ ...feature, locations: segments.map(([a, b]) => [a + 1, b]) })) }, null, 2), 'application/json', dossier);
  }

  function setEvent(index) {
    state.event = index;
    const event = state.detail.events[index];
    state.centerR = (event.r + event.rn / 2) / state.detail.referenceLength;
    state.centerQ = (event.q + event.qn / 2) / state.detail.sampleLength;
    state.zoom = Math.max(state.zoom, 4);
  }

  function setFeature(index) {
    state.feature = index === state.feature ? -1 : index;
    state.event = -1;
    state.eventFilter = 'all';
    state.page = 0;
    if (state.feature < 0) return;
    const feature = state.detail.features[state.feature];
    const event = feature.linked[0];
    if (event !== undefined) setEvent(event);
    else {
      const [start, end] = feature.segments[0];
      state.centerR = Core.mod((start + end) / 2 - state.detail.rCut, state.detail.referenceLength) / state.detail.referenceLength;
      state.centerQ = state.centerR;
      state.zoom = Math.max(state.zoom, 4);
    }
  }

  async function onClick(event) {
    const button = event.target.closest('button[data-cf]');
    if (!button) return;
    const action = button.dataset.cf;
    const value = button.dataset.value;
    const index = Number(button.dataset.index);
    if (action === 'close') { hide({ restoreSurface: true }); return; }
    if (action === 'cancel') { cancel(); render(); return; }
    if (state.busy) return;
    state.error = state.notice = '';
    try {
      if (action === 'tab') {
        if (value === 'inspect' && !state.detail) {
          const row = state.rows[state.sample];
          return openDetail(state.sample, selectedSample().expected ?? row.rank[0]);
        }
        state.tab = value;
        $('.cf-body', pane()).scrollTop = 0;
      } else if (action === 'file') $(`#cfFile-${value}`, pane()).click();
      else if (action === 'demo' || action === 'new') {
        if (state.data.references.length || state.data.samples.length) {
          const prompt = action === 'demo' ? '¿Cargar el ejemplo en lugar del expediente actual?' : '¿Empezar un expediente vacío?';
          if (!global.confirm(`${prompt} Puedes guardar el expediente actual antes de continuar.`)) return;
        }
        if (action === 'new') { load(blank()); render(); return; }
        load(Core.demo());
        return runWorker('run', state.data);
      } else if (action === 'remove') remove(value, index);
      else if (action === 'paste') { add(state.pasteRole, Core.parse(state.paste)); state.paste = ''; }
      else if (action === 'editor') {
        const studio = global._synbioState;
        const file = studio?.activeFile;
        const source = file?.model?.getValue?.() || studio?.editor?.getModel?.()?.getValue?.() || '';
        add(state.pasteRole, Core.parse(source, file?.name || 'Editor de SynBio Studio'));
      } else if (action === 'run') return runWorker('run', state.data);
      else if (action === 'inspect' || action === 'pattern') {
        $('.cf-body', pane()).scrollTop = 0;
        return openDetail(index, Number(value), action === 'pattern' ? Number(button.dataset.event) : -1);
      } else if (action === 'event') setEvent(index);
      else if (action === 'feature') setFeature(index);
      else if (action === 'page') state.page += Number(value);
      else if (action === 'pan') {
        const delta = Number(value) / (state.zoom * 1.5);
        state.centerR = Math.min(1, Math.max(0, state.centerR + delta));
        state.centerQ = Math.min(1, Math.max(0, state.centerQ + delta));
      } else if (action === 'reset-map') { state.zoom = 1; state.centerR = state.centerQ = 0.5; }
      else if (action === 'save') download('expediente.synforensics.json', JSON.stringify(state.data, null, 2), 'application/json');
      else if (action === 'csv') {
        const rows = state.rows.flatMap((row, s) => row.cells.map((cell, r) => [state.data.samples[s].name, state.data.references[r].name,
          state.data.samples[s].expected === r, row.verdict, cell.exact, cell.coverage, cell.identity, cell.matches, cell.events, state.data.demo]));
        download('lote.csv', csv([['muestra', 'referencia', 'esperada', 'veredicto', 'exacta', 'cobertura', 'identidad_comparable', 'bases_identicas', 'hallazgos', 'demostracion'], ...rows]), 'text/csv');
      } else if (action === 'events-csv') {
        const rows = state.detail.events.map((item) => [item.type, ...eventCoords(item, state.detail), item.rn, item.qn, item.reason]);
        download('hallazgos.csv', csv([['tipo', 'coordenadas_referencia', 'coordenadas_muestra', 'bp_referencia', 'bp_muestra', 'motivo'], ...rows]), 'text/csv');
      } else if (action === 'report') await exportReport();
      else if (action === 'fasta') {
        const sample = selectedSample();
        download('muestra.fasta', `>${sample.name.replace(/[\r\n>]/g, ' ')}${state.data.demo ? ' [demo sintetica]' : ''}\n${sample.sequence.match(/.{1,70}/g).join('\n')}\n`);
      }
    } catch (error) { state.error = error.message; }
    if (!['file', 'save', 'csv', 'events-csv', 'fasta', 'report'].includes(action)) {
      render();
      if (action === 'event' || action === 'feature') $(`[data-cf="${action}"][data-index="${index}"]`, pane())?.focus({ preventScroll: true });
    } else renderStatus();
  }

  function onChange({ target }) {
    if (target.type === 'file') {
      const files = [...target.files];
      target.value = '';
      void readFiles(target.dataset.role, files);
      return;
    }
    if (state.busy) return;
    const { field, index } = target.dataset;
    const value = target.value;
    if (field === 'name') { state.data.name = value.trim() || 'Nuevo expediente'; return; }
    if (field === 'paste-role') { state.pasteRole = value; return; }
    if (field === 'inspect-sample') {
      const sample = Number(value);
      return openDetail(sample, state.data.samples[sample].expected ?? state.rows[sample].rank[0]);
    }
    if (field === 'inspect-reference') return openDetail(state.sample, Number(value));
    if (field === 'filter') state.filter = value;
    else if (field === 'zoom') state.zoom = Number(value);
    else if (field === 'event-filter') { state.eventFilter = value; state.page = 0; }
    else if (field === 'topology') { state.data.references[index].topology = value; resetResults(); }
    else if (field === 'partial') { state.data.samples[index].partial = target.checked; resetResults(); }
    else if (field === 'expected') { state.data.samples[index].expected = value === '' ? null : Number(value); resetResults(); }
    else if (field === 'assign-all' && value !== '') {
      state.data.samples.forEach((sample) => { if (sample.expected === null) sample.expected = Number(value); });
      resetResults();
    } else return;
    render();
  }

  function open() {
    if (isOpen()) { pane().style.display = 'flex'; render(); return true; }
    const panel = pane();
    if (!panel) return false;
    for (const id of ['welcomeScreen', 'editorContainer', 'circuitCanvasContainer']) {
      const surface = document.getElementById(id);
      if (surface) surface.style.display = 'none';
    }
    panel.dataset.workspacePerspective = KEY;
    panel.classList.add('cf-host');
    panel.style.display = 'flex';
    panel.innerHTML = `<div class="cf-shell"><header class="cf-header"><div class="cf-brand"><span aria-hidden="true">⟐</span><div><small>SYNBIO STUDIO / IDENTIDAD MOLECULAR</small><h2>Construct Forensics</h2></div></div><div class="cf-actions"><span class="cf-local">● Motor local</span><button data-cf="new">Nuevo expediente</button><button data-cf="file" data-value="project">Abrir expediente</button><button data-cf="save">Guardar expediente</button><button data-cf="close" aria-label="Cerrar Construct Forensics">×</button></div></header>
      <main class="cf-body"><section class="cf-hero"><div><small>DISEÑO VS. ADN OBSERVADO</small><h1>¿Qué constructo<br><em>tienes realmente?</em></h1><p>Cruza el lote con tus diseños, reconstruye sus diferencias y abre la evidencia de cada muestra hasta la base.</p><div class="cf-actions"><button class="cf-primary" data-cf="demo">Investigar lote de ejemplo →</button><span id="cfDemoMark" class="cf-tag cf-info" hidden>Datos sintéticos</span></div></div>
      <svg viewBox="0 0 420 190" class="cf-hero-graphic" aria-hidden="true"><g stroke="#597987" stroke-width="1" fill="none" opacity=".52"><path d="M20 40H400M20 75H400M20 110H400M20 145H400M20 180H400"/><path d="M40 20V180M100 20V180M160 20V180M220 20V180M280 20V180M340 20V180M400 20V180"/></g><g fill="#7de9d3" fill-opacity=".23"><path d="M34 54h89l38 80H42zM137 54h46l20 80h-32zM284 54h96l18 80h-95z"/></g><path d="M192 54h77l25 80h-83z" fill="#df9efb" fill-opacity=".24"/><path d="M196 57l95 78m-25-77l-56 77" stroke="#df9efb" stroke-width="2" stroke-dasharray="3 5"/><g stroke-width="9" stroke-linecap="round"><path d="M34 54h89m14 0h46m101 0h96M42 134h119m10 0h32m100 0h95" stroke="#7de9d3"/><path d="M192 54h77m-58 80h83" stroke="#df9efb"/></g><circle cx="240" cy="94" r="32" fill="none" stroke="#df9efb" stroke-opacity=".7"/><circle cx="240" cy="94" r="45" fill="none" stroke="#df9efb" stroke-opacity=".24"/><path d="M274 127l21 21" stroke="#df9efb" stroke-width="2"/></svg></section>
      <div id="cfRunContext" class="cf-context" hidden></div><nav id="cfNav" class="cf-nav" aria-label="Etapas del expediente"></nav><div id="cfStatus" role="status" aria-live="polite"></div><div id="cfData"></div>
      <details class="cf-method"><summary>Cómo se calcula la evidencia</summary><p>El motor comprueba igualdad exacta por rotación circular y complemento inverso. Para pares distintos encadena anclas de ADN únicas, alinea los tramos acotados y busca bloques exactos fuera de orden. Las regiones repetitivas, ambiguas o sin anclas suficientes pueden quedar sin resolver. Las coordenadas corresponden al archivo original y empiezan en 1.</p><p>La cobertura indica qué fracción de la referencia tiene una columna comparable con una base llamada en la muestra. La identidad se calcula solo sobre columnas comparables, incluidos los indels resueltos. Las lecturas parciales no generan llamadas de deleción en los extremos descubiertos. Las llamadas AB1 se tratan siempre como parciales.</p></details></main>
      <input id="cfFile-references" data-role="references" type="file" accept=".fa,.fasta,.fna,.gb,.gbk,.genbank,.txt" multiple hidden><input id="cfFile-samples" data-role="samples" type="file" accept=".fa,.fasta,.fna,.gb,.gbk,.genbank,.txt,.ab1" multiple hidden><input id="cfFile-project" data-role="project" type="file" accept=".json" hidden></div>`;
    const shell = $('.cf-shell', panel);
    shell.addEventListener('click', onClick);
    shell.addEventListener('change', onChange);
    shell.addEventListener('input', ({ target }) => { if (target.id === 'cfPaste') state.paste = target.value; });
    render();
    return true;
  }

  function hide({ restoreSurface = false } = {}) {
    if (!isOpen()) return false;
    const panel = pane();
    delete panel.dataset.workspacePerspective;
    panel.classList.remove('cf-host');
    panel.style.display = 'none';
    panel.replaceChildren();
    if (restoreSurface) {
      $('.activity-icon[data-panel="construct-forensics"]')?.classList.remove('active');
      global._synbioAPI?.switchToEditorView?.();
    }
    return true;
  }

  global.ConstructForensicsWorkbench = { open, hide, isOpen };
})(window);
