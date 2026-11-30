(function (global) {
  'use strict';
  const L = global.FoldStudioLabCore;
  const C = global.SynBioFoldStudioCore;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const label = (chain) => chain || 'Sin ID';
  const state = { pdb: '', result: null, cutoff: 5, worker: null, busy: false, error: '', library: [], selected: 0, chainA: '', chainB: '', page: 0, face: 0, lastComparison: null };
  let bridge;
  const residue = (index) => { const r = state.result.residues[index]; return `${label(r.chain)} · ${r.aa}${r.number}${r.insertion}`; };
  function sync(pdb) {
    if (state.pdb === pdb) return;
    state.worker?.terminate(); state.worker = null; state.pdb = pdb; state.result = state.lastComparison = null; state.busy = false; state.error = ''; state.page = state.face = 0;
    const first = C.parsePdb(pdb, { plddt: false }).residues[0]; state.chainA = first?.pdbChain || '';
  }
  function worker(data, callback) {
    if (state.busy) return;
    const sourcePdb = state.pdb;
    state.busy = true; state.error = ''; state.worker = new Worker('panels/fold-studio-lab-worker.js');
    state.worker.onmessage = ({ data: message }) => {
      state.busy = false; state.worker.terminate(); state.worker = null;
      if (bridge.getPdb() !== sourcePdb) return;
      if (message.error) state.error = message.error;
      else {
        try { callback(message); } catch (error) { state.error = error.message; }
      }
      bridge.render();
    };
    state.worker.onerror = (error) => { state.worker?.terminate(); state.worker = null; state.busy = false; state.error = error.message; bridge.render(); };
    state.worker.postMessage(data); bridge.render();
  }
  function exportText(name, content, type = 'text/plain') {
    const url = URL.createObjectURL(new Blob([content], { type })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function status() { return `${state.busy ? '<p role="status">Calculando en local…</p><button data-fl="cancel" class="fold-btn">Cancelar</button>' : ''}${state.error ? `<p role="alert" class="fold-warn">${esc(state.error)}</p>` : ''}`; }
  const button = (action, text, index = '') => `<button type="button" class="fold-btn tiny" data-fl="${action}" data-index="${index}" ${state.busy ? 'disabled' : ''}>${text}</button>`;
  function render(pdb, tab) {
    sync(pdb);
    if (tab === 'local-library') return library();
    const r = state.result;
    const head = `<section class="fold-card"><h4>${tab === 'ligands' ? 'Entorno de ligandos, iones y cofactores' : 'Atlas de cadenas e interfaces atómicas'}</h4><p class="fold-note">${tab === 'ligands' ? 'Grupos HETATM y residuos proteicos cercanos en el primer modelo. Se excluye agua.' : 'Contactos mínimos entre átomos pesados de cadenas distintas. Un par de residuos cuenta una sola vez.'}</p><div class="fold-chiprow"><label>Umbral <select id="flCutoff">${[3, 4, 5, 6, 8].map((n) => `<option value="${n}" ${state.cutoff === n ? 'selected' : ''}>${n} Å</option>`).join('')}</select></label>${button('analyze', r ? 'Recalcular' : 'Analizar coordenadas')}${r ? button('report', 'Informe local JSON') : ''}</div>${status()}</section>`;
    if (!r) return head;
    if (tab === 'ligands') return head + `<div class="fold-stack">${r.ligands.map((ligand, i) => `<section class="fold-card"><h4>${esc(ligand.name)} · ${esc(label(ligand.chain))} ${ligand.number}${esc(ligand.insertion)}</h4><p>${ligand.atomCount} átomos pesados · ${ligand.contacts.length} residuos dentro de ${r.cutoff} Å</p>${button('ligand', 'Enfocar entorno en 3D', i)}<div class="fold-chiprow">${ligand.contacts.slice(0, 30).map((hit) => button('residue', `${esc(residue(hit.index))} · ${hit.distance.toFixed(2)} Å`, hit.index)).join('')}</div>${ligand.contacts.length > 30 ? '<p class="fold-note">Los contactos restantes están en el informe JSON.</p>' : ''}</section>`).join('') || '<p class="fold-note">Este PDB no contiene grupos HETATM distintos de agua.</p>'}</div><p class="fold-note">La proximidad geométrica describe el entorno presente en el archivo. No mide afinidad de unión, actividad ni ocupación funcional.</p>`;
    const face = r.interfaces[state.face];
    const pairs = face?.pairs.slice(state.page * 40, (state.page + 1) * 40) || [];
    return head + `<div class="fold-stack"><section class="fold-card"><h4>Cadenas y continuidad de backbone</h4>${r.chains.map((chain, i) => `<div class="fl-chain"><b>${esc(label(chain.id))} · ${chain.residues.length} residuos</b><span>${chain.gaps.length} huecos de numeración · ${chain.breaks.length} distancias Cα &gt; 4,5 Å · ${chain.incomplete.length} backbones incompletos</span><div class="fold-chiprow">${button('chain', 'Enfocar cadena', i)}${button('pdb', 'PDB de cadena', i)}${button('fasta', 'FASTA', i)}${button('design-chain', 'Diseñar esta cadena', i)}</div>${chain.breaks.slice(0, 5).map((item) => button('break', `${esc(residue(item.a))} ↔ ${esc(residue(item.b))} · ${item.distance.toFixed(1)} Å`, `${item.a},${item.b}`)).join('')}</div>`).join('')}</section>
      <section class="fold-card"><h4>Red de interfaces</h4><div class="fold-chiprow">${r.interfaces.map((item, i) => button('face', `${esc(item.chains.map(label).join(' ↔ '))} · ${item.pairs.length} pares`, i)).join('') || '<span>Sin contactos entre cadenas al umbral elegido.</span>'}</div>${face ? `<p>${esc(face.chains.map(label).join(' ↔ '))} · ${face.residues.length} residuos · mínimo ${face.minimum.toFixed(2)} Å</p><div class="fold-chiprow">${button('interface', 'Enfocar interfaz')}${button('fixed-interface', 'Diseñar ' + esc(label(face.chains[0])) + ' conservando interfaz')}${button('csv', 'Exportar pares CSV')}</div><div class="fl-pairs">${pairs.map((pair) => `<div>${button('pair', `${esc(residue(pair.a))} ↔ ${esc(residue(pair.b))}`, `${pair.a},${pair.b}`)}<span>${pair.distance.toFixed(2)} Å · ${esc(pair.atomA)} / ${esc(pair.atomB)}</span></div>`).join('')}</div><div class="fold-chiprow">${state.page > 0 ? button('prev', 'Anterior') : ''}<span>Página ${state.page + 1}/${Math.ceil(face.pairs.length / 40)}</span>${(state.page + 1) * 40 < face.pairs.length ? button('next', 'Siguiente') : ''}</div>` : ''}</section>
      <section class="fold-card"><h4>Residuos con más socios entre cadenas</h4><div class="fold-chiprow">${r.hotspots.slice(0, 24).map((h) => button('residue', `${esc(residue(h.index))} · ${h.partners} socios`, h.index)).join('') || 'Sin interfaz detectada.'}</div><p class="fold-note">El número de socios cuenta vecinos geométricos. La energía de unión requiere métodos adicionales.</p></section></div>`;
  }
  function library() {
    const current = C.parsePdb(state.pdb, { plddt: false });
    const ids = [...new Set(current.residues.map((r) => r.pdbChain))];
    const chosen = state.library[state.selected];
    const options = (chains, value) => chains.map((id) => `<option value="${esc(id)}" ${id === value ? 'selected' : ''}>${esc(label(id))}</option>`).join('');
    return `<div class="fold-stack"><section class="fold-card"><h4>Colección de estructuras locales</h4><p class="fold-note">Añade hasta seis PDB. Selecciona una cadena de cada estructura para alinear secuencias y superponer sus carbonos alfa.</p>${button('files', 'Añadir PDB locales')}<input id="flFiles" type="file" accept=".pdb,.ent" multiple hidden>${status()}
      <div class="fl-library">${state.library.map((item, i) => `<div>${button('select', esc(item.name), i)} <small>${item.residues} residuos · ${item.chains.length} cadenas</small>${button('remove', 'Quitar', i)}</div>`).join('')}</div>
      ${chosen ? `<label>Cadena actual <select id="flChainA">${options(ids, state.chainA)}</select></label><label> Referencia <select id="flChainB">${options(chosen.chains, state.chainB)}</select></label><p>${esc(chosen.name)}</p>${button('compare', 'Superponer cadenas y ver desviaciones')}` : ''}
      ${state.lastComparison ? `<p>Última comparación · ${esc(state.lastComparison.name)} · RMSD ${state.lastComparison.result.rmsd?.toFixed(3)} Å · ${state.lastComparison.result.alignedLength} pares alineados</p>${button('comparison-json', 'Exportar superposición JSON')}${button('comparison-csv', 'Desviación por residuo CSV')}` : ''}</section></div>`;
  }
  function bind(panel, callbacks) {
    bridge = callbacks;
    panel.querySelector('#flCutoff')?.addEventListener('change', (e) => {
      if (state.busy) return;
      state.cutoff = Number(e.target.value); state.result = null; bridge.render();
    });
    for (const key of ['A', 'B']) panel.querySelector(`#flChain${key}`)?.addEventListener('change', (e) => {
      if (state.busy) return;
      state[`chain${key}`] = e.target.value; state.lastComparison = null;
    });
    panel.querySelector('#flFiles')?.addEventListener('change', async (e) => {
      const files = [...e.target.files];
      try {
        if (files.length + state.library.length > 6 || files.some((f) => f.size > 8 * 1024 * 1024)) throw new Error('Admite seis archivos PDB de hasta 8 MiB cada uno.');
        const records = [];
        for (const file of files) {
          const pdb = await file.text(); const parsed = C.parsePdb(pdb, { plddt: false });
          if (!parsed.residueCount) throw new Error(`${file.name} no contiene residuos con Cα.`);
          records.push({ name: file.name, pdb, residues: parsed.residueCount, chains: [...new Set(parsed.residues.map((r) => r.pdbChain))] });
        }
        state.library.push(...records); state.selected = state.library.length - records.length; state.chainB = state.library[state.selected].chains[0]; state.lastComparison = null; state.error = '';
      } catch (error) { state.error = error.message; } bridge.render();
    });
    panel.querySelectorAll('[data-fl]').forEach((el) => el.addEventListener('click', async () => {
      const action = el.dataset.fl; const i = Number(el.dataset.index); const r = state.result;
      if (action === 'cancel') { state.worker?.terminate(); state.worker = null; state.busy = false; bridge.render(); return; }
      if (state.busy) return;
      state.error = '';
      try {
        if (action === 'analyze') return worker({ action, pdb: state.pdb, cutoff: state.cutoff }, (message) => { state.result = message.result; state.page = state.face = 0; });
        if (action === 'face') { state.face = i; state.page = 0; }
        if (action === 'next') state.page++;
        if (action === 'prev') state.page--;
        if (action === 'residue') return bridge.show([i]);
        if (action === 'pair' || action === 'break') return bridge.show(el.dataset.index.split(',').map(Number));
        if (action === 'interface') return bridge.show(r.interfaces[state.face].residues);
        if (action === 'ligand') return bridge.ligand(r.ligands[i]);
        if (action === 'chain') return bridge.show(r.chains[i].residues.map((item) => item.index));
        if (action === 'report') exportText('fold-assembly-analysis.json', JSON.stringify(r, null, 2), 'application/json');
        if (action === 'pdb') exportText(`chain-${r.chains[i].id || 'blank'}.pdb`, L.extract(state.pdb, r.chains[i].id));
        if (action === 'fasta') exportText(`chain-${r.chains[i].id || 'blank'}.fasta`, C.toFasta(r.chains[i].sequence, `PDB-chain-${r.chains[i].id || 'blank'}`));
        if (action === 'design-chain' || action === 'fixed-interface') {
          const face = r.interfaces[state.face];
          const id = action === 'design-chain' ? r.chains[i].id : face.chains[0];
          const positions = action === 'design-chain' ? [] : face.residues.filter((index) => r.residues[index].chain === id).map((index) => { const item = r.residues[index]; return { number: item.number, insertion: item.insertion }; });
          return await global.ProteinDesignWorkbench.fromStructure(state.pdb, id, positions);
        }
        if (action === 'csv') {
          const rows = r.interfaces[state.face].pairs.map((pair) => [residue(pair.a), residue(pair.b), pair.atomA, pair.atomB, pair.distance].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
          exportText('fold-interface.csv', ['residue_a,residue_b,atom_a,atom_b,distance_A', ...rows].join('\n'), 'text/csv');
        }
        if (action === 'files') { panel.querySelector('#flFiles').click(); return; }
        if (action === 'select') { state.selected = i; state.chainB = state.library[i].chains[0]; state.lastComparison = null; }
        if (action === 'remove') { state.library.splice(i, 1); state.selected = 0; state.chainB = state.library[0]?.chains[0] || ''; state.lastComparison = null; }
        if (action === 'compare') {
          const item = state.library[state.selected];
          return worker({ action, pdb: state.pdb, reference: item.pdb, chainA: state.chainA, chainB: state.chainB }, (message) => {
            if (!message.comparison.ok) throw new Error(message.comparison.error);
            state.lastComparison = { name: item.name, chainA: state.chainA, chainB: state.chainB, result: message.comparison };
            bridge.overlay(message.comparison, message.reference, `${item.name} · ${label(state.chainB)}`);
          });
        }
        if (action === 'comparison-json') exportText('fold-comparison.json', JSON.stringify(state.lastComparison, null, 2), 'application/json');
        if (action === 'comparison-csv') exportText('fold-deviations.csv', ['chain_a,residue_a,insertion_a,chain_b,residue_b,insertion_b,distance_A', ...state.lastComparison.result.perResidue.map((p) => [state.lastComparison.chainA, p.resA, p.iCodeA || '', state.lastComparison.chainB, p.resB, p.iCodeB || '', p.distance].join(','))].join('\n'), 'text/csv');
      } catch (error) { state.error = error.message; }
      bridge.render();
    }));
  }
  global.FoldStudioLab = { render, bind };
})(window);
