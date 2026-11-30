/* Exploración de contactos Cα, navegación por cadena y medición en el visor. */
(function (global) {
  'use strict';

  const Core = global.SynBioFoldStudioCore;
  const PAGE = 48;
  const SIZE = 384;
  const chainOf = (residue) => residue.pdbChain ?? residue.chain;
  const chainLabel = (chain) => chain || 'Sin ID';
  const position = (residue) => `${residue.resSeq}${residue.iCode}`;
  const residueLabel = (residue) => `${chainLabel(chainOf(residue))} · ${residue.aa}${position(residue)}`;
  const key = (chain, number, insertion = '') => `${chain}:${number}:${insertion}`;
  const keyOf = (residue) => key(chainOf(residue), residue.resSeq, residue.iCode);

  function create(report) {
    const { residues, contacts } = report.explorer;
    const chains = new Map();
    residues.forEach((residue) => {
      const chain = chainOf(residue);
      if (!chains.has(chain)) chains.set(chain, []);
      chains.get(chain).push(residue);
    });
    return {
      residues,
      contacts,
      chains,
      chain: chains.keys().next().value,
      cutoff: 8,
      scope: 'all',
      page: 0,
      selection: [],
      ruler: false,
      visible: [],
      sasa: new Map((report.deep?.sasa?.perResidue || []).map((item) => [keyOf(item), item])),
      backbone: new Map((report.deep?.ramachandran?.perResidue || []).map((item) => [keyOf(item), item])),
    };
  }

  function filterContacts(model) {
    return model.contacts.filter((contact) => contact.distance <= model.cutoff
      && (model.scope === 'all' || (model.scope === 'inter' ? contact.interChain : !contact.interChain)));
  }

  function residueDetails(residue, model, report, esc) {
    const sasa = model.sasa.get(keyOf(residue));
    const backbone = model.backbone.get(keyOf(residue));
    const info = [
      ['pLDDT', report.structure.hasPlddt ? residue.b.toFixed(1) : ''],
      ['Exposición relativa', sasa ? `${(sasa.rsa * 100).toFixed(0)} %` : ''],
      ['φ', Number.isFinite(backbone?.phi) ? `${backbone.phi.toFixed(0)}°` : ''],
      ['ψ', Number.isFinite(backbone?.psi) ? `${backbone.psi.toFixed(0)}°` : ''],
    ].filter(([, value]) => value);
    if (!info.length) return '';
    return `<div class="fold-residue-details"><b>${esc(residueLabel(residue))}</b>${info.map(([name, value]) => `<span>${name} <strong>${value}</strong></span>`).join('')}</div>`;
  }

  function render(model, report, esc) {
    const chain = model.chains.get(model.chain);
    const start = model.page * PAGE;
    const page = chain.slice(start, start + PAGE);
    const selected = model.selection.map((index) => model.residues[index]);
    const [a, b] = selected;
    const selection = model.selection;
    const contacts = filterContacts(model);
    model.visible = contacts;
    const interCount = contacts.reduce((sum, c) => sum + Number(c.interChain), 0);
    const closest = contacts
      .filter((c) => !a || selection.includes(c.i) || selection.includes(c.j))
      .reduce((list, contact) => {
        if (list.length < 8 || contact.distance < list[7].distance) {
          list.push(contact);
          list.sort((x, y) => x.distance - y.distance);
          if (list.length > 8) list.pop();
        }
        return list;
      }, []);
    const labelOf = (index) => esc(residueLabel(model.residues[index]));
    return `
      <div class="fold-explorer fold-stack">
        <section class="fold-card fold-residue-card">
          <div class="fold-section-heading">
            <div><div class="fold-kicker">01 / NAVEGACIÓN</div><h3>Explorador de residuos</h3></div>
            <button type="button" class="fold-btn tiny ${model.ruler ? 'active' : ''}" data-fold-explore="ruler" aria-pressed="${model.ruler}">Regla Cα</button>
          </div>
          <div class="fold-explore-tools">
            <label>Cadena <select class="fold-select" data-fold-explore="chain">${[...model.chains].map(([id, list]) => `<option value="${esc(id)}" ${model.chain === id ? 'selected' : ''}>${esc(chainLabel(id))} · ${list.length} aa</option>`).join('')}</select></label>
            <form id="foldResidueSearch"><input class="fold-input" name="position" aria-label="Número PDB del residuo" placeholder="Ej. 42 o 42A" required><button class="fold-btn tiny">Ir</button></form>
          </div>
          <div class="fold-residue-grid" aria-label="Residuos modelados de la cadena">
            ${page.map((r) => `<button type="button" data-fold-residue="${r.index}" aria-label="${esc(residueLabel(r))}" aria-pressed="${selection.includes(r.index)}" title="${esc(residueLabel(r))}"><strong>${r.aa}</strong><small>${esc(position(r))}</small></button>`).join('')}
          </div>
          <div class="fold-page"><button class="fold-btn tiny" type="button" data-fold-explore="prev" aria-label="Página anterior" ${start === 0 ? 'disabled' : ''}>←</button><span>${start + 1}–${start + page.length} de ${chain.length} aa</span><button class="fold-btn tiny" type="button" data-fold-explore="next" aria-label="Página siguiente" ${start + PAGE >= chain.length ? 'disabled' : ''}>→</button></div>
          <div class="fold-measure" aria-live="polite">
            ${b ? `<strong>${Core.distance(a, b).toFixed(2)} Å</strong><span>${esc(residueLabel(a))} ↔ ${esc(residueLabel(b))}</span>`
              : a ? `<strong>${esc(residueLabel(a))}</strong><span>${model.ruler ? 'Selecciona el segundo residuo.' : 'Seleccionado en el visor 3D.'}</span>`
              : `<span>${model.ruler ? 'Selecciona dos residuos en la secuencia o en la molécula.' : 'Selecciona un residuo en la secuencia o en la molécula.'}</span>`}
            ${a ? '<button class="fold-btn tiny" type="button" data-fold-explore="clear">Limpiar</button>' : ''}
          </div>
          ${selected.map((residue) => residueDetails(residue, model, report, esc)).join('')}
        </section>

        <section class="fold-card fold-map-card">
          <div class="fold-section-heading">
            <div><div class="fold-kicker">02 / TOPOLOGÍA</div><h3>Mapa de contactos</h3></div>
            <button class="fold-btn tiny" type="button" data-fold-explore="csv" ${contacts.length ? '' : 'disabled'}>Exportar CSV</button>
          </div>
          <div class="fold-explore-tools">
            <label>Radio <select class="fold-select" data-fold-explore="cutoff">${[6, 8, 10, 12].map((cutoff) => `<option value="${cutoff}" ${model.cutoff === cutoff ? 'selected' : ''}>≤ ${cutoff} Å</option>`).join('')}</select></label>
            <label>Pares <select class="fold-select" data-fold-explore="scope">${[['all', 'Todos'], ['intra', 'Misma cadena'], ['inter', 'Entre cadenas']].map(([id, title]) => `<option value="${id}" ${model.scope === id ? 'selected' : ''}>${title}</option>`).join('')}</select></label>
          </div>
          <div class="fold-map-stats"><b>${contacts.length.toLocaleString('es-ES')} pares</b><span>${interCount.toLocaleString('es-ES')} entre cadenas</span></div>
          <figure class="fold-contact-figure">
            <canvas id="foldContactCanvas" width="${SIZE}" height="${SIZE}" aria-label="Mapa simétrico de contactos Cα. Los contactos de la tabla también se pueden seleccionar."></canvas>
            <figcaption id="foldMapHint">${contacts.length ? 'Pulsa un punto para ver su distancia en 3D.' : 'No hay pares para estos filtros.'}</figcaption>
          </figure>
          <div class="fold-map-legend"><span><i></i>Misma cadena</span><span><i></i>Entre cadenas</span><span>Separación mínima en cadena · 3 posiciones</span></div>
          <div class="fold-contact-list" aria-label="Contactos más próximos">
            <div class="fold-kicker">${b ? 'CONTACTOS DE LA SELECCIÓN' : a ? `VECINOS DE ${esc(residueLabel(a))}` : 'PARES MÁS CERCANOS'}</div>
            ${closest.length ? closest.map((c) => `<button type="button" data-fold-pair="${c.i},${c.j}"><span>${labelOf(c.i)} <i>↔</i> ${labelOf(c.j)}</span><b>${c.distance.toFixed(2)} Å</b></button>`).join('') : '<p class="fold-note">Sin contactos en esta selección.</p>'}
          </div>
        </section>
      </div>`;
  }

  function bindMap(canvas, model, onPair) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const ordered = [...model.chains.values()].flat();
    const scale = SIZE / ordered.length;
    const at = [];
    ordered.forEach((r, i) => { at[r.index] = Math.min(SIZE - 1, Math.floor((i + 0.5) * scale)); });
    const dots = new Map();
    ctx.fillStyle = '#080e1a';
    ctx.fillRect(0, 0, SIZE, SIZE);
    let offset = 0;
    for (const list of model.chains.values()) {
      const span = list.length * scale;
      ctx.fillStyle = '#111d30';
      ctx.fillRect(offset, offset, span, span);
      ctx.fillStyle = '#35435c';
      ctx.fillRect(offset, 0, 1, SIZE);
      ctx.fillRect(0, offset, SIZE, 1);
      if (span > 25) {
        ctx.fillStyle = '#9caec9';
        ctx.font = '11px monospace';
        ctx.fillText(chainLabel(chainOf(list[0])), offset + 5, offset + 13, span - 10);
      }
      offset += span;
    }
    const mark = (x, y, contact) => {
      const key = y * SIZE + x;
      const previous = dots.get(key);
      if (previous && (previous.interChain && !contact.interChain
        || previous.interChain === contact.interChain && previous.distance <= contact.distance)) return;
      dots.set(key, contact);
    };
    for (const c of model.visible) {
      mark(at[c.i], at[c.j], c);
      mark(at[c.j], at[c.i], c);
    }
    const dotSize = Math.min(5, Math.max(1, scale * 0.7));
    for (const [key, c] of dots) {
      ctx.fillStyle = c.interChain ? '#5eead4' : '#a78bfa';
      ctx.fillRect(key % SIZE - (dotSize - 1) / 2, Math.floor(key / SIZE) - (dotSize - 1) / 2, dotSize, dotSize);
    }
    for (const index of model.selection) {
      ctx.fillStyle = '#fbbf2488';
      ctx.fillRect(at[index], 0, 1, SIZE);
      ctx.fillRect(0, at[index], SIZE, 1);
    }
    if (model.selection.length === 2) {
      const [x, y] = model.selection.map((index) => at[index]);
      ctx.strokeStyle = '#fbbf24';
      ctx.strokeRect(x - 4, y - 4, 9, 9);
      ctx.strokeRect(y - 4, x - 4, 9, 9);
    }
    const find = (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((event.clientX - rect.left) * SIZE / rect.width);
      const y = Math.floor((event.clientY - rect.top) * SIZE / rect.height);
      const radius = Math.min(16, Math.ceil(6 * SIZE / rect.width));
      let best = null;
      let nearest = radius ** 2 + 1;
      for (let dy = -radius; dy <= radius; dy += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (x + dx < 0 || x + dx >= SIZE || y + dy < 0 || y + dy >= SIZE) continue;
          const d2 = dx ** 2 + dy ** 2;
          if (d2 >= nearest) continue;
          const hit = dots.get((y + dy) * SIZE + x + dx);
          if (hit) { best = hit; nearest = d2; }
        }
      }
      return best;
    };
    const hint = canvas.nextElementSibling;
    const initial = hint.textContent;
    canvas.addEventListener('pointermove', (event) => {
      const hit = find(event);
      canvas.style.cursor = hit ? 'pointer' : 'crosshair';
      hint.textContent = hit ? `${residueLabel(model.residues[hit.i])} ↔ ${residueLabel(model.residues[hit.j])} · ${hit.distance.toFixed(2)} Å` : initial;
    });
    canvas.addEventListener('pointerleave', () => { hint.textContent = initial; });
    canvas.addEventListener('click', (event) => {
      const hit = find(event);
      if (hit) onPair([hit.i, hit.j]);
    });
  }

  function csv(model) {
    const rows = model.visible.map(({ i, j, distance, interChain }) => {
      const [a, b] = [model.residues[i], model.residues[j]];
      const fields = [chainOf(a), position(a), a.aa, chainOf(b), position(b), b.aa];
      const cells = fields.map((value) => `"${String(value).replace(/"/g, '""')}"`);
      return [...cells, distance.toFixed(3), interChain ? 'inter' : 'intra'].join(',');
    });
    return ['chain_a,residue_a,aa_a,chain_b,residue_b,aa_b,distance_angstrom,scope', ...rows].join('\r\n');
  }

  global.SynBioFoldExplorer = { PAGE, create, render, bindMap, csv, chainOf, position, key, keyOf };
})(window);
