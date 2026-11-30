/* ============================================================================
   biosafety-tools-engine.js — 15 herramientas interactivas de bioseguridad
   ----------------------------------------------------------------------------
   Cada herramienta:
     - Renderiza un formulario operativo (no texto, no resumen).
     - Hace cálculos reales basados en estándares (WHO LBM4, CDC BMBL 6th,
       NIH Guidelines, IATA DGR, OECD, ISO 35001, EPA, CWA 15793, AS/NZS 2243.3).
     - Devuelve resultados accionables (números, recomendaciones, checklists).
     - Persiste sus inputs en localStorage por tool-id.

   API pública:
     window.BiosafetyTools = {
       TOOLS: [{ id, label, group, desc, render(host) }],
       byId(id) -> tool,
       mountInto(host, id) -> renderiza herramienta por id
     }
   ============================================================================ */
(function (global) {
  'use strict';

  // ── utilidades ───────────────────────────────────────────────────────────
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  const fmt = (n, d = 2) => (n == null || isNaN(n)) ? '—' : Number(n).toFixed(d);
  const sci = (n, d = 2) => (n == null || isNaN(n)) ? '—' : Number(n).toExponential(d);
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  function uid(p) { return p + '_' + Math.random().toString(36).slice(2, 8); }

  function loadState(toolId) {
    try { return JSON.parse(localStorage.getItem('bsTools.' + toolId) || '{}'); } catch (_) { return {}; }
  }
  function saveState(toolId, data) {
    try { localStorage.setItem('bsTools.' + toolId, JSON.stringify(data)); } catch (_) {}
  }

  function shell(toolId, title, headerExtra, bodyHtml, refs) {
    return `
      <div class="bst-tool" data-bst-tool="${esc(toolId)}">
        <div class="bst-tool-head">
          <span class="bst-tool-title">${esc(title)}</span>
          ${headerExtra || ''}
          <span class="bst-tool-spacer"></span>
          <button type="button" class="bst-btn-mini" data-bst-action="reset">Reset</button>
        </div>
        <div class="bst-tool-body">${bodyHtml}</div>
        ${refs ? `<div class="bst-refs">📚 ${refs}</div>` : ''}
      </div>`;
  }

  function bindReset(host, toolId, onReset) {
    host.querySelector('[data-bst-action="reset"]')?.addEventListener('click', () => {
      try { localStorage.removeItem('bsTools.' + toolId); } catch (_) {}
      if (typeof onReset === 'function') onReset();
    });
  }

  function field(labelText, inputHtml) {
    return `<label class="bst-field"><span>${esc(labelText)}</span>${inputHtml}</label>`;
  }

  function pill(text, kind) {
    const cls = kind ? 'bst-pill ' + kind : 'bst-pill';
    return `<span class="${cls}">${esc(text)}</span>`;
  }

  function appendAudit(action, details) {
    try {
      const BSE = global.BioSafetyEngine;
      if (BSE && typeof BSE.addAuditEntry === 'function') {
        BSE.addAuditEntry(action, details || {});
      }
    } catch (_) {}
  }

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 1 — WHO LBM4 Risk Assessment Wizard (puntuación cuantitativa)
  // ════════════════════════════════════════════════════════════════════════
  const T_RISK = {
    id: 'tRiskAssess',
    label: 'Evaluación de riesgo WHO LBM4',
    group: 'Evaluación',
    desc: 'Wizard de 10 ítems del marco WHO LBM4 (4ª ed.) con score cuantitativo y BSL recomendado.',
    refs: 'WHO Laboratory Biosafety Manual 4th ed. (2020) — Risk Assessment monograph',
    render(host) {
      const s = Object.assign({
        agentRG: 2, transmission: 1, dose: 1, host: 0, environ: 1,
        procedure: 2, volume: 1, concentration: 1, staff: 1, controls: 0,
      }, loadState(T_RISK.id));
      const opt = (v, label) => `<option value="${v}">${esc(label)}</option>`;
      const sel = (name, opts, val) => `<select name="${name}">${opts.map(([v,l]) => `<option value="${v}" ${Number(val)===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
      host.innerHTML = shell(T_RISK.id, 'Evaluación de riesgo · WHO LBM4', '', `
        <div class="bst-grid-2">
          ${field('Risk Group del agente (NIH/WHO)', sel('agentRG', [[1,'RG-1 (no patogénico)'],[2,'RG-2 (moderado)'],[3,'RG-3 (alto, transmisión limitada)'],[4,'RG-4 (alto, transmisión aérea)']], s.agentRG))}
          ${field('Modo de transmisión', sel('transmission', [[0,'Contacto directo'],[1,'Fómites'],[2,'Vector-borne'],[3,'Aerosol/respiratorio']], s.transmission))}
          ${field('Dosis infectiva ID50', sel('dose', [[0,'Alta (>10⁶ UFC)'],[1,'Media (10³–10⁶)'],[2,'Baja (<10³)'],[3,'Muy baja (<10²)']], s.dose))}
          ${field('Host range (humano)', sel('host', [[0,'No infecta humanos'],[1,'Oportunista'],[2,'Infecta sanos'],[3,'Infecta inmunocomprometidos+sanos']], s.host))}
          ${field('Estabilidad ambiental', sel('environ', [[0,'Inestable'],[1,'Días'],[2,'Semanas'],[3,'Meses/años']], s.environ))}
          ${field('Procedimiento (genera aerosoles?)', sel('procedure', [[0,'Manipulación cerrada'],[1,'Pipeteo'],[2,'Sonicación/centrifugación'],[3,'Cultivo a gran escala']], s.procedure))}
          ${field('Volumen de cultivo', sel('volume', [[0,'<10 mL'],[1,'10–100 mL'],[2,'0.1–1 L'],[3,'>1 L']], s.volume))}
          ${field('Concentración', sel('concentration', [[0,'Diluido'],[1,'Estándar'],[2,'Concentrado'],[3,'Stock viral']], s.concentration))}
          ${field('Experiencia del personal', sel('staff', [[0,'Experto >5 años'],[1,'Entrenado 1–5'],[2,'Estudiante supervisado'],[3,'Sin formación']], s.staff))}
          ${field('Controles de ingeniería', sel('controls', [[0,'BSC II + presión negativa + HEPA'],[1,'BSC II'],[2,'Bench abierto + EPP'],[3,'Sin controles']], s.controls))}
        </div>
        <div class="bst-actions">
          <button type="button" class="bst-btn primary" data-bst-go="calc">Calcular riesgo</button>
        </div>
        <div class="bst-output" data-bst-out></div>
      `, T_RISK.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        const data = {};
        host.querySelectorAll('select').forEach(el => { data[el.name] = Number(el.value); });
        Object.assign(s, data);
        const score = data.agentRG*15 + data.transmission*8 + data.dose*7 + data.host*6 + data.environ*5
                    + data.procedure*8 + data.volume*4 + data.concentration*5 + data.staff*7 + data.controls*9;
        const max = 15*4+8*3+7*3+6*3+5*3+8*3+4*3+5*3+7*3+9*3;
        const pct = (score / max) * 100;
        let bsl = 1, level = 'BAJO', kind = 'safe';
        if (pct >= 70 || data.agentRG >= 4) { bsl = 4; level = 'MUY ALTO'; kind = 'alert'; }
        else if (pct >= 50 || data.agentRG >= 3) { bsl = 3; level = 'ALTO'; kind = 'alert'; }
        else if (pct >= 25 || data.agentRG >= 2) { bsl = 2; level = 'MODERADO'; kind = 'warn'; }
        const recs = [];
        if (data.procedure >= 2) recs.push('Realizar procedimientos generadores de aerosoles dentro de BSC Class II/III');
        if (data.controls >= 2) recs.push('CONTROLES INSUFICIENTES — instalar BSC y HEPA antes de proceder');
        if (data.staff >= 2) recs.push('Requiere formación adicional + supervisión documentada');
        if (data.volume >= 2 && data.concentration >= 2) recs.push('Cultivo concentrado a gran escala: exige biocontención secundaria + plan de derrames');
        if (bsl >= 3) recs.push('Notificación al IBC y revisión por oficial de bioseguridad institucional');
        saveState(T_RISK.id, s);
        appendAudit('RISK_ASSESSMENT_WHO', { score, pct, bsl, level });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Score</span><strong>${score}/${max}</strong></div>
            <div class="bst-kpi"><span>%</span><strong>${fmt(pct,1)}%</strong></div>
            <div class="bst-kpi"><span>Riesgo</span><strong>${pill(level, kind)}</strong></div>
            <div class="bst-kpi"><span>BSL recomendado</span><strong>BSL-${bsl}</strong></div>
          </div>
          <div class="bst-bar"><div class="bst-bar-fill ${kind}" style="width:${pct}%"></div></div>
          <ul class="bst-list">${recs.map(r => `<li>${esc(r)}</li>`).join('') || '<li>Sin recomendaciones adicionales.</li>'}</ul>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_RISK.id, () => T_RISK.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 2 — Selector de EPP por agente y procedimiento
  // ════════════════════════════════════════════════════════════════════════
  const T_PPE = {
    id: 'tPPESelect',
    label: 'Selector EPP (PPE)',
    group: 'Operaciones',
    desc: 'Recomienda EPP por nivel BSL, tipo de exposición y rutas de transmisión (basado en BMBL 6th).',
    refs: 'CDC BMBL 6th ed., OSHA 1910.132, EN 14126',
    render(host) {
      const s = Object.assign({ bsl:2, aerosol:false, splash:true, sharps:false, prions:false, chemo:false }, loadState(T_PPE.id));
      host.innerHTML = shell(T_PPE.id, 'Selector EPP', '', `
        <div class="bst-grid-2">
          ${field('Nivel BSL', `<select name="bsl">${[1,2,3,4].map(n=>`<option value="${n}" ${s.bsl===n?'selected':''}>BSL-${n}</option>`).join('')}</select>`)}
          <label class="bst-check"><input type="checkbox" name="aerosol" ${s.aerosol?'checked':''}/> Genera aerosoles</label>
          <label class="bst-check"><input type="checkbox" name="splash" ${s.splash?'checked':''}/> Riesgo de salpicadura</label>
          <label class="bst-check"><input type="checkbox" name="sharps" ${s.sharps?'checked':''}/> Uso de objetos cortopunzantes</label>
          <label class="bst-check"><input type="checkbox" name="prions" ${s.prions?'checked':''}/> Manipula priones / TSE</label>
          <label class="bst-check"><input type="checkbox" name="chemo" ${s.chemo?'checked':''}/> Citotóxicos / quimioterápicos</label>
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Recomendar EPP</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_PPE.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.bsl = Number(host.querySelector('[name=bsl]').value);
        ['aerosol','splash','sharps','prions','chemo'].forEach(k => s[k] = host.querySelector(`[name=${k}]`).checked);
        const ppe = new Set();
        ppe.add('Bata de laboratorio cerrada');
        ppe.add('Guantes nitrilo (cambiar entre tareas)');
        if (s.bsl >= 2) ppe.add('Gafas de seguridad o pantalla facial');
        if (s.bsl >= 3) { ppe.add('Bata de tyvek con puños elásticos'); ppe.add('Doble par de guantes'); ppe.add('Cubrezapatos'); ppe.add('Respirador PAPR o N95 con fit-test'); }
        if (s.bsl >= 4) { ppe.add('Traje presión positiva (positive-pressure suit)'); ppe.add('Suministro de aire externo'); ppe.add('Ducha química de salida'); }
        if (s.aerosol) ppe.add('Trabajar dentro de BSC Class II o superior + N95/PAPR');
        if (s.splash) ppe.add('Pantalla facial completa + delantal impermeable');
        if (s.sharps) ppe.add('Guantes resistentes a cortes (nivel A4 EN388)');
        if (s.prions) { ppe.add('Doble guante + manga reforzada'); ppe.add('Material desechable; descontaminar con NaOH 1N + autoclave 134°C 18min'); }
        if (s.chemo) { ppe.add('Guantes quimioterapia ASTM D6978'); ppe.add('Bata cerrada espalda con puños'); ppe.add('Trabajar en BSC clase II tipo B2 o aislador'); }
        saveState(T_PPE.id, s);
        appendAudit('PPE_RECOMMEND', { bsl: s.bsl, items: ppe.size });
        out.innerHTML = `<ul class="bst-list">${[...ppe].map(p => `<li>✓ ${esc(p)}</li>`).join('')}</ul>`;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_PPE.id, () => T_PPE.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 3 — Calculadora de inactivación de autoclave
  // ════════════════════════════════════════════════════════════════════════
  const T_AUTOCLAVE = {
    id: 'tAutoclave',
    label: 'Validación de autoclave (D-value, F0)',
    group: 'Operaciones',
    desc: 'Calcula D-value, Z-value y F0 efectivo; verifica reducción logarítmica para esterilización.',
    refs: 'ISO 17665-1, USP <1229.2>, AAMI ST79',
    render(host) {
      const s = Object.assign({ T:121, t:30, Z:10, N0:1e9, Nf:1e-6 }, loadState(T_AUTOCLAVE.id));
      host.innerHTML = shell(T_AUTOCLAVE.id, 'Validación de autoclave', '', `
        <div class="bst-grid-2">
          ${field('Temperatura T (°C)', `<input type="number" name="T" value="${s.T}" step="0.5"/>`)}
          ${field('Tiempo t (min)', `<input type="number" name="t" value="${s.t}" step="1"/>`)}
          ${field('Z-value (°C)', `<input type="number" name="Z" value="${s.Z}" step="0.5"/>`)}
          ${field('Carga inicial N₀ (UFC)', `<input type="number" name="N0" value="${s.N0}" step="1e3"/>`)}
          ${field('Carga objetivo Nf (UFC)', `<input type="number" name="Nf" value="${s.Nf}" step="1e-3"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Calcular F₀ y SAL</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_AUTOCLAVE.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        ['T','t','Z','N0','Nf'].forEach(k => s[k] = Number(host.querySelector(`[name=${k}]`).value));
        const F0 = s.t * Math.pow(10, (s.T - 121) / s.Z);
        const logRed = Math.log10(s.N0 / s.Nf);
        const D121 = F0 / logRed;
        const SAL = s.N0 * Math.pow(10, -F0 / D121);
        const ok = SAL <= 1e-6;
        saveState(T_AUTOCLAVE.id, s);
        appendAudit('AUTOCLAVE_VALIDATE', { F0, logRed, ok });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>F₀ equivalente</span><strong>${fmt(F0,2)} min</strong></div>
            <div class="bst-kpi"><span>Reducción log requerida</span><strong>${fmt(logRed,1)} log</strong></div>
            <div class="bst-kpi"><span>D₁₂₁ implícito</span><strong>${fmt(D121,2)} min</strong></div>
            <div class="bst-kpi"><span>SAL final</span><strong>${sci(SAL,1)}</strong></div>
            <div class="bst-kpi"><span>Estatus</span><strong>${ok ? pill('CONFORME (SAL ≤ 10⁻⁶)','safe') : pill('NO CONFORME','alert')}</strong></div>
          </div>
          ${ok ? '' : '<div class="bst-warn">Aumenta tiempo o temperatura. Para residuos categoría A se recomienda F₀ ≥ 30 min.</div>'}
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_AUTOCLAVE.id, () => T_AUTOCLAVE.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 4 — Calculadora de dilución de desinfectante
  // ════════════════════════════════════════════════════════════════════════
  const T_DISINFECT = {
    id: 'tDisinfect',
    label: 'Dilución de desinfectante (C₁V₁=C₂V₂)',
    group: 'Operaciones',
    desc: 'Calcula volumen de stock para preparar desinfectantes (lejía, etanol, glutaraldehído) según patógeno objetivo.',
    refs: 'EPA List-N, EN 14476, BMBL 6 App. B',
    render(host) {
      const PATHOGENS = {
        'enveloped':   { name:'Virus envuelto (SARS-CoV-2)', cMin: 500 },
        'nonenveloped':{ name:'Virus no envuelto (Norovirus)', cMin: 5000 },
        'mycobac':     { name:'Mycobacterium tuberculosis',    cMin: 5000 },
        'spore':       { name:'Esporas (Bacillus, Clostridium)', cMin: 10000 },
        'prion':       { name:'Priones',                       cMin: 20000 },
      };
      const s = Object.assign({ stockPct:5.25, target:'enveloped', volumeML:1000, agent:'NaOCl' }, loadState(T_DISINFECT.id));
      host.innerHTML = shell(T_DISINFECT.id, 'Dilución de desinfectante', '', `
        <div class="bst-grid-2">
          ${field('Agente', `<select name="agent">${['NaOCl (lejía)','Etanol','Glutaraldehído','H₂O₂','Ácido peracético'].map(a=>`<option ${s.agent===a?'selected':''}>${a}</option>`).join('')}</select>`)}
          ${field('Stock (% activo)', `<input type="number" name="stockPct" value="${s.stockPct}" step="0.1"/>`)}
          ${field('Patógeno objetivo', `<select name="target">${Object.entries(PATHOGENS).map(([k,v])=>`<option value="${k}" ${s.target===k?'selected':''}>${esc(v.name)}</option>`).join('')}</select>`)}
          ${field('Volumen final (mL)', `<input type="number" name="volumeML" value="${s.volumeML}" step="100"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Calcular</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_DISINFECT.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.agent = host.querySelector('[name=agent]').value;
        s.stockPct = Number(host.querySelector('[name=stockPct]').value);
        s.target = host.querySelector('[name=target]').value;
        s.volumeML = Number(host.querySelector('[name=volumeML]').value);
        const minPpm = PATHOGENS[s.target].cMin;
        const stockPpm = s.stockPct * 10000;
        const stockML = (minPpm * s.volumeML) / stockPpm;
        const waterML = s.volumeML - stockML;
        const ratio = stockML > 0 ? (s.volumeML / stockML).toFixed(0) : '∞';
        saveState(T_DISINFECT.id, s);
        appendAudit('DISINFECT_DILUTE', { agent: s.agent, target: s.target, ppm: minPpm });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Conc. mínima</span><strong>${minPpm} ppm</strong></div>
            <div class="bst-kpi"><span>Stock</span><strong>${fmt(stockML,1)} mL</strong></div>
            <div class="bst-kpi"><span>Agua/diluyente</span><strong>${fmt(waterML,1)} mL</strong></div>
            <div class="bst-kpi"><span>Dilución</span><strong>1:${ratio}</strong></div>
            <div class="bst-kpi"><span>Tiempo contacto</span><strong>${s.target==='spore'||s.target==='prion'?'≥30 min':'≥10 min'}</strong></div>
          </div>
          <div class="bst-note">Preparar fresco; lejía pierde 50% actividad en 30 días; etanol no esporicida.</div>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_DISINFECT.id, () => T_DISINFECT.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 5 — Generador de etiqueta IATA UN3373/UN2814 + manifiesto
  // ════════════════════════════════════════════════════════════════════════
  const T_IATA = {
    id: 'tIATA',
    label: 'Embalaje IATA UN3373 / UN2814',
    group: 'Logística',
    desc: 'Selecciona código UN, instrucción de embalaje, etiquetas requeridas y genera AWB stub.',
    refs: 'IATA DGR 65th ed., ICAO Doc 9284, 49 CFR 173.196/199',
    render(host) {
      const s = Object.assign({ category:'B', volumeML:50, dryIce:true, sender:'', receiver:'' }, loadState(T_IATA.id));
      host.innerHTML = shell(T_IATA.id, 'Embalaje IATA / transporte', '', `
        <div class="bst-grid-2">
          ${field('Categoría', `<select name="category"><option value="A" ${s.category==='A'?'selected':''}>A — UN2814 (riesgo grave: Ebola, B. anthracis…)</option><option value="B" ${s.category==='B'?'selected':''}>B — UN3373 (muestras diagnósticas/clínicas)</option><option value="exempt" ${s.category==='exempt'?'selected':''}>Exempt (no infeccioso)</option></select>`)}
          ${field('Volumen interno (mL)', `<input type="number" name="volumeML" value="${s.volumeML}" step="10"/>`)}
          <label class="bst-check"><input type="checkbox" name="dryIce" ${s.dryIce?'checked':''}/> Hielo seco (UN1845)</label>
          ${field('Remitente', `<input type="text" name="sender" value="${esc(s.sender)}" placeholder="Nombre/institución"/>`)}
          ${field('Destinatario', `<input type="text" name="receiver" value="${esc(s.receiver)}" placeholder="Nombre/institución"/>`)}
        </div>
        <div class="bst-actions">
          <button type="button" class="bst-btn primary" data-bst-go="calc">Generar etiqueta + AWB</button>
          <button type="button" class="bst-btn" data-bst-go="print">Vista imprimible</button>
        </div>
        <div class="bst-output" data-bst-out></div>
      `, T_IATA.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = (printable) => {
        s.category = host.querySelector('[name=category]').value;
        s.volumeML = Number(host.querySelector('[name=volumeML]').value);
        s.dryIce = host.querySelector('[name=dryIce]').checked;
        s.sender = host.querySelector('[name=sender]').value;
        s.receiver = host.querySelector('[name=receiver]').value;
        const cat = s.category;
        const un = cat==='A'?'UN2814':cat==='B'?'UN3373':'—';
        const pi = cat==='A'?'PI 620':cat==='B'?'PI 650':'—';
        let limit = cat==='A' ? (s.volumeML <= 50 ? 'Pasajero OK ≤50 mL' : 'Sólo carga') : '4L o 4kg por bulto';
        const labels = [];
        if (cat==='A') labels.push('Etiqueta clase 6.2 "INFECTIOUS SUBSTANCE"');
        if (cat==='B') labels.push('Marca UN3373 + texto "Biological Substance, Category B"');
        if (s.dryIce) labels.push('Etiqueta clase 9 + UN1845 + masa neta hielo seco');
        labels.push('Etiqueta de orientación ↑↑ (frágil)');
        labels.push('Datos remitente y destinatario en exterior');
        saveState(T_IATA.id, s);
        appendAudit('IATA_PACKAGE', { un, pi });
        const awb = `<pre class="bst-awb">SHIPPER:        ${s.sender || '—'}
CONSIGNEE:      ${s.receiver || '—'}
UN NUMBER:      ${un}
PROPER NAME:    ${cat==='A'?'INFECTIOUS SUBSTANCE, AFFECTING HUMANS':cat==='B'?'BIOLOGICAL SUBSTANCE, CATEGORY B':'NON-DG'}
PACKING INSTR:  ${pi}
QUANTITY:       ${s.volumeML} mL
DRY ICE:        ${s.dryIce?'YES (UN1845)':'NO'}
EMERGENCY TEL:  +__-___-_______ (24h)
SHIPPER DECLARATION SIGNED: ____________________</pre>`;
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>UN</span><strong>${un}</strong></div>
            <div class="bst-kpi"><span>Packing Instr.</span><strong>${pi}</strong></div>
            <div class="bst-kpi"><span>Limit</span><strong>${limit}</strong></div>
            <div class="bst-kpi"><span>Aprobación</span><strong>${cat==='A'?pill('Requiere DGSA','warn'):pill('Sin DGSA','safe')}</strong></div>
          </div>
          <ul class="bst-list">${labels.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
          ${awb}
        `;
        if (printable) setTimeout(() => window.print(), 50);
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', () => calc(false));
      host.querySelector('[data-bst-go="print"]').addEventListener('click', () => calc(true));
      bindReset(host, T_IATA.id, () => T_IATA.render(host));
      calc(false);
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 6 — Spill Response Builder (NaOCl, contención, tiempo)
  // ════════════════════════════════════════════════════════════════════════
  const T_SPILL = {
    id: 'tSpillResp',
    label: 'Plan de respuesta a derrames',
    group: 'Operaciones',
    desc: 'Genera procedimiento paso a paso para derrames biológicos según volumen, BSL y localización.',
    refs: 'BMBL 6 App. K, ABSA Anthology of Biosafety',
    render(host) {
      const s = Object.assign({ volume:50, bsl:2, location:'bench' }, loadState(T_SPILL.id));
      host.innerHTML = shell(T_SPILL.id, 'Spill Response Builder', '', `
        <div class="bst-grid-2">
          ${field('Volumen derramado (mL)', `<input type="number" name="volume" value="${s.volume}" step="10"/>`)}
          ${field('Nivel BSL', `<select name="bsl">${[1,2,3,4].map(n=>`<option value="${n}" ${s.bsl===n?'selected':''}>BSL-${n}</option>`).join('')}</select>`)}
          ${field('Localización', `<select name="location">${[['bench','Mesa abierta'],['bsc','Dentro de BSC'],['centrifuge','Centrífuga'],['floor','Suelo'],['corridor','Pasillo']].map(([v,l])=>`<option value="${v}" ${s.location===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Generar protocolo</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_SPILL.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.volume = Number(host.querySelector('[name=volume]').value);
        s.bsl = Number(host.querySelector('[name=bsl]').value);
        s.location = host.querySelector('[name=location]').value;
        const aerosolWait = (s.location==='centrifuge' || s.bsl>=3) ? 30 : (s.location==='bsc' ? 5 : 10);
        const naocl = '1:10 (5000 ppm cloro libre)';
        const steps = [];
        steps.push(`1. Aviso: alertar a personal y aislar zona. Si se generaron aerosoles, evacuar y esperar **${aerosolWait} min**.`);
        if (s.bsl>=3) steps.push('2. Contactar oficial bioseguridad (BSO) y registrar incidente en cadena de custodia.');
        steps.push(`${s.bsl>=3?3:2}. Colocar EPP doble guante, bata desechable, pantalla facial, respirador N95/PAPR.`);
        steps.push(`${s.bsl>=3?4:3}. Cubrir derrame con papel absorbente; verter ${naocl} desde el borde hacia el centro. Tiempo contacto **≥20 min**.`);
        steps.push(`${s.bsl>=3?5:4}. Recoger con pinzas (no manos), depositar en bolsa autoclave; descontaminar superficie con ${naocl} fresco.`);
        steps.push(`${s.bsl>=3?6:5}. Autoclavar todo el material a 121°C/30 min (validar con indicador biológico G. stearothermophilus).`);
        steps.push(`${s.bsl>=3?7:6}. Documentar en registro de incidentes con foto/vídeo, notificar IBC en ≤24 h.`);
        if (s.location==='centrifuge') steps.unshift('0. NO ABRIR la centrífuga durante 30 min — los aerosoles deben sedimentar.');
        const kits = [];
        kits.push(`Papel absorbente: ${Math.ceil(s.volume/20)} hojas (capacidad ~20 mL/u)`);
        kits.push(`NaOCl 1:10: ${Math.ceil(s.volume*3)} mL`);
        kits.push('Guantes nitrilo (2 pares), bata desechable, pantalla facial');
        kits.push('Bolsas autoclave rojo, etiquetas biopeligro, pinzas largas');
        if (s.bsl>=3) kits.push('Respirador N95 fit-tested o PAPR');
        saveState(T_SPILL.id, s);
        appendAudit('SPILL_PLAN', { volume: s.volume, bsl: s.bsl, location: s.location });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Espera aerosoles</span><strong>${aerosolWait} min</strong></div>
            <div class="bst-kpi"><span>Desinfectante</span><strong>${naocl}</strong></div>
            <div class="bst-kpi"><span>Contacto mínimo</span><strong>20 min</strong></div>
          </div>
          <h5 class="bst-h5">Procedimiento</h5>
          <ol class="bst-list bst-list-ol">${steps.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
          <h5 class="bst-h5">Kit a desplegar</h5>
          <ul class="bst-list">${kits.map(p => `<li>☐ ${esc(p)}</li>`).join('')}</ul>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_SPILL.id, () => T_SPILL.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 7 — Calculadora de exchanges/h y recovery time de BSC/cuarto
  // ════════════════════════════════════════════════════════════════════════
  const T_ACH = {
    id: 'tACH',
    label: 'Cálculo ACH y tiempo de purga',
    group: 'Ingeniería',
    desc: 'Calcula renovaciones de aire por hora (ACH) y tiempo de recuperación 99/99.9% para BSC, cuarto o anteroom.',
    refs: 'CDC NIOSH, ANSI/ASHRAE 170, NSF/ANSI 49',
    render(host) {
      const s = Object.assign({ volume:30, cfm:120, target:99.9 }, loadState(T_ACH.id));
      host.innerHTML = shell(T_ACH.id, 'Air changes & recovery time', '', `
        <div class="bst-grid-2">
          ${field('Volumen del recinto (m³)', `<input type="number" name="volume" value="${s.volume}" step="1"/>`)}
          ${field('Caudal extracción (CFM)', `<input type="number" name="cfm" value="${s.cfm}" step="10"/>`)}
          ${field('% remoción objetivo', `<select name="target"><option value="99" ${s.target===99?'selected':''}>99%</option><option value="99.9" ${s.target===99.9?'selected':''}>99.9%</option><option value="99.99" ${s.target===99.99?'selected':''}>99.99%</option></select>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Calcular</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_ACH.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.volume = Number(host.querySelector('[name=volume]').value);
        s.cfm = Number(host.querySelector('[name=cfm]').value);
        s.target = Number(host.querySelector('[name=target]').value);
        const m3perh = s.cfm * 1.699;
        const ach = m3perh / s.volume;
        const k = Math.log(1 - s.target/100);
        const tMin = -60 * k / ach;
        let bsl = 'BSL-1/2';
        if (ach >= 12) bsl = 'BSL-3 ✓ (≥12 ACH CDC)';
        else if (ach >= 6) bsl = 'BSL-2+ animal';
        saveState(T_ACH.id, s);
        appendAudit('ACH_CALC', { ach, tMin });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>ACH</span><strong>${fmt(ach,1)} /h</strong></div>
            <div class="bst-kpi"><span>Tiempo purga ${s.target}%</span><strong>${fmt(tMin,1)} min</strong></div>
            <div class="bst-kpi"><span>Compatibilidad</span><strong>${pill(bsl, ach>=12?'safe':ach>=6?'warn':'alert')}</strong></div>
          </div>
          <div class="bst-note">CDC requiere ≥12 ACH para BSL-3, presión negativa –50 Pa, sin recirculación.</div>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_ACH.id, () => T_ACH.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 8 — QMRA dose-response (exponencial / beta-Poisson)
  // ════════════════════════════════════════════════════════════════════════
  const T_QMRA = {
    id: 'tQMRADose',
    label: 'QMRA dose-response',
    group: 'Modelado',
    desc: 'Calcula probabilidad de infección con modelos exponencial y beta-Poisson para patógenos de referencia.',
    refs: 'Haas, Rose & Gerba "QMRA" 2nd ed.; QMRAwiki',
    render(host) {
      const PATHOGENS = {
        'ecoli':   { name:'E. coli O157:H7',     model:'beta', a:0.49, b:1.5e6 },
        'salmon':  { name:'Salmonella spp.',     model:'beta', a:0.31, b:2.5e4 },
        'rota':    { name:'Rotavirus',           model:'beta', a:0.253, b:0.426 },
        'crypto':  { name:'Cryptosporidium',     model:'exp',  k:0.0042 },
        'giardia': { name:'Giardia',             model:'exp',  k:0.0199 },
        'tb':      { name:'M. tuberculosis (alveolar)', model:'exp', k:1.96e-3 },
        'sars':    { name:'SARS-CoV-2 (hamster)', model:'exp', k:1.49e-3 },
      };
      const s = Object.assign({ pathogen:'sars', dose:1000 }, loadState(T_QMRA.id));
      host.innerHTML = shell(T_QMRA.id, 'QMRA dose-response', '', `
        <div class="bst-grid-2">
          ${field('Patógeno', `<select name="pathogen">${Object.entries(PATHOGENS).map(([k,v])=>`<option value="${k}" ${s.pathogen===k?'selected':''}>${esc(v.name)}</option>`).join('')}</select>`)}
          ${field('Dosis (UFC/PFU/oocistes)', `<input type="number" name="dose" value="${s.dose}" step="1"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Calcular P(infección)</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_QMRA.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.pathogen = host.querySelector('[name=pathogen]').value;
        s.dose = Number(host.querySelector('[name=dose]').value);
        const p = PATHOGENS[s.pathogen];
        let pInf;
        if (p.model === 'exp') pInf = 1 - Math.exp(-p.k * s.dose);
        else pInf = 1 - Math.pow(1 + s.dose / p.b, -p.a);
        const dosesForP01 = p.model==='exp' ? -Math.log(1-0.01)/p.k : p.b * (Math.pow(1-0.01, -1/p.a) - 1);
        let kind='safe', label='ACEPTABLE';
        if (pInf > 1e-4) { kind='warn'; label='ATENCIÓN'; }
        if (pInf > 1e-2) { kind='alert'; label='ALTO RIESGO'; }
        saveState(T_QMRA.id, s);
        appendAudit('QMRA_CALC', { pathogen: s.pathogen, dose: s.dose, pInf });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Modelo</span><strong>${p.model==='exp'?'Exponencial':'Beta-Poisson'}</strong></div>
            <div class="bst-kpi"><span>P(infección)</span><strong>${sci(pInf,3)}</strong></div>
            <div class="bst-kpi"><span>Dosis para 1% riesgo</span><strong>${fmt(dosesForP01,1)}</strong></div>
            <div class="bst-kpi"><span>Veredicto</span><strong>${pill(label, kind)}</strong></div>
          </div>
          <div class="bst-note">Umbral US-EPA agua potable: P(infección) anual ≤ 10⁻⁴.</div>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_QMRA.id, () => T_QMRA.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 9 — Centrifuge / Aerosol decay (Wells-Riley simplificado)
  // ════════════════════════════════════════════════════════════════════════
  const T_AEROSOL = {
    id: 'tAerosolWR',
    label: 'Wells-Riley · transmisión por aerosol',
    group: 'Modelado',
    desc: 'Calcula probabilidad de infección por aerosol según concentración de quanta, ACH y tiempo.',
    refs: 'Wells (1955), Riley (1978), Buonanno et al. 2020',
    render(host) {
      const s = Object.assign({ q:50, p:0.5, t:30, ach:6, V:50, n:5 }, loadState(T_AEROSOL.id));
      host.innerHTML = shell(T_AEROSOL.id, 'Wells-Riley aerosol', '', `
        <div class="bst-grid-2">
          ${field('Quanta emission q (q/h)', `<input type="number" name="q" value="${s.q}" step="1"/>`)}
          ${field('Tasa respiratoria p (m³/h)', `<input type="number" name="p" value="${s.p}" step="0.1"/>`)}
          ${field('Tiempo exposición t (min)', `<input type="number" name="t" value="${s.t}" step="1"/>`)}
          ${field('ACH del recinto', `<input type="number" name="ach" value="${s.ach}" step="0.5"/>`)}
          ${field('Volumen V (m³)', `<input type="number" name="V" value="${s.V}" step="5"/>`)}
          ${field('Personas susceptibles n', `<input type="number" name="n" value="${s.n}" step="1"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Calcular</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_AEROSOL.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        ['q','p','t','ach','V','n'].forEach(k => s[k] = Number(host.querySelector(`[name=${k}]`).value));
        const tH = s.t/60;
        const inhaled = (s.q * s.p * tH) / (s.ach * s.V) * (1 - (1-Math.exp(-s.ach*tH))/(s.ach*tH));
        const P = 1 - Math.exp(-inhaled);
        const expected = P * s.n;
        let kind='safe', label='BAJO';
        if (P>0.01) { kind='warn'; label='MODERADO'; }
        if (P>0.1) { kind='alert'; label='ALTO'; }
        saveState(T_AEROSOL.id, s);
        appendAudit('AEROSOL_WR', { P, expected });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Quanta inhaladas</span><strong>${fmt(inhaled,3)}</strong></div>
            <div class="bst-kpi"><span>P(infección)</span><strong>${sci(P,3)}</strong></div>
            <div class="bst-kpi"><span>Casos esperados</span><strong>${fmt(expected,2)}</strong></div>
            <div class="bst-kpi"><span>Riesgo</span><strong>${pill(label, kind)}</strong></div>
          </div>
        `;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_AEROSOL.id, () => T_AEROSOL.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 10 — Plantilla de NSABB DURC review (5 tests)
  // ════════════════════════════════════════════════════════════════════════
  const T_DURC_NSABB = {
    id: 'tDURCNSABB',
    label: 'NSABB DURC checklist (7 categorías)',
    group: 'Cumplimiento',
    desc: 'Aplica los 7 criterios formales del HHS/NSABB para identificar Dual-Use Research of Concern.',
    refs: 'HHS P3CO Policy 2017; NSABB criteria',
    render(host) {
      const CRITERIA = [
        'Mejorar transmisibilidad humana',
        'Aumentar virulencia/patogenicidad',
        'Conferir resistencia a profilaxis/terapia',
        'Re-crear patógeno erradicado o controlado',
        'Modificar host range hacia humanos',
        'Mejorar evasión inmune',
        'Aumentar estabilidad/diseminación',
      ];
      const s = Object.assign({ checks: Array(7).fill(false), agent:'', justification:'' }, loadState(T_DURC_NSABB.id));
      if (!Array.isArray(s.checks) || s.checks.length !== 7) s.checks = Array(7).fill(false);
      host.innerHTML = shell(T_DURC_NSABB.id, 'NSABB DURC checklist', '', `
        ${field('Agente seleccionado (uno de los 15 listed)', `<input type="text" name="agent" value="${esc(s.agent)}" placeholder="ej. SARS-CoV, Avian influenza H5N1…"/>`)}
        <div class="bst-checks">${CRITERIA.map((c,i)=>`<label class="bst-check"><input type="checkbox" data-idx="${i}" ${s.checks[i]?'checked':''}/> ${esc(c)}</label>`).join('')}</div>
        ${field('Justificación científica (resumen)', `<textarea name="justification" rows="3">${esc(s.justification)}</textarea>`)}
        <div class="bst-actions">
          <button type="button" class="bst-btn primary" data-bst-go="calc">Evaluar y registrar</button>
          <button type="button" class="bst-btn" data-bst-go="export">Exportar PDF/JSON</button>
        </div>
        <div class="bst-output" data-bst-out></div>
      `, T_DURC_NSABB.refs);
      const out = host.querySelector('[data-bst-out]');
      const collect = () => {
        s.agent = host.querySelector('[name=agent]').value;
        s.justification = host.querySelector('[name=justification]').value;
        s.checks = [...host.querySelectorAll('[data-idx]')].map(el => el.checked);
      };
      const calc = () => {
        collect();
        const flagged = s.checks.filter(Boolean).length;
        const isDURC = flagged >= 1;
        let kind = isDURC ? (flagged>=3?'alert':'warn') : 'safe';
        const recs = [];
        if (isDURC) {
          recs.push('Notificar a Institutional Review Entity (IRE) en ≤30 días.');
          recs.push('Solicitar revisión P3CO HHS Department-Level Review si involucra PPP.');
          recs.push('Implementar plan de mitigación (containment + comunicación responsable).');
        } else recs.push('No clasificado como DURC; mantener vigilancia y revisar tras cada modificación.');
        saveState(T_DURC_NSABB.id, s);
        appendAudit('DURC_NSABB', { agent: s.agent, flagged, isDURC });
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Criterios marcados</span><strong>${flagged}/7</strong></div>
            <div class="bst-kpi"><span>Clasificación</span><strong>${pill(isDURC?'DURC':'No DURC', kind)}</strong></div>
          </div>
          <ul class="bst-list">${recs.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>
        `;
      };
      const exportData = () => {
        collect();
        const blob = new Blob([JSON.stringify({ exportedAt:new Date().toISOString(), ...s }, null, 2)], { type:'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `nsabb-durc-${Date.now()}.json`; a.click();
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      host.querySelector('[data-bst-go="export"]').addEventListener('click', exportData);
      bindReset(host, T_DURC_NSABB.id, () => T_DURC_NSABB.render(host));
      calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 11 — IBC Protocol Builder (formulario formal)
  // ════════════════════════════════════════════════════════════════════════
  const T_IBC_FORM = {
    id: 'tIBCForm',
    label: 'IBC Protocol Builder',
    group: 'Cumplimiento',
    desc: 'Genera plantilla NIH IBC con organismo, vectores, host, contención y firmas.',
    refs: 'NIH Guidelines for Research Involving rDNA, Sect. III',
    render(host) {
      const s = Object.assign({
        title:'', pi:'', dept:'', organism:'', host:'', vector:'', insert:'',
        bsl:2, animal:false, plant:false, largeScale:false, fund:'NIH'
      }, loadState(T_IBC_FORM.id));
      host.innerHTML = shell(T_IBC_FORM.id, 'IBC Protocol Builder', '', `
        <div class="bst-grid-2">
          ${field('Título del proyecto', `<input type="text" name="title" value="${esc(s.title)}"/>`)}
          ${field('PI (nombre completo)', `<input type="text" name="pi" value="${esc(s.pi)}"/>`)}
          ${field('Departamento / Institución', `<input type="text" name="dept" value="${esc(s.dept)}"/>`)}
          ${field('Funder', `<select name="fund">${['NIH','NSF','DARPA','EU H2020','Privado'].map(f=>`<option ${s.fund===f?'selected':''}>${f}</option>`).join('')}</select>`)}
          ${field('Organismo donador', `<input type="text" name="organism" value="${esc(s.organism)}"/>`)}
          ${field('Host', `<input type="text" name="host" value="${esc(s.host)}"/>`)}
          ${field('Vector', `<input type="text" name="vector" value="${esc(s.vector)}"/>`)}
          ${field('Inserto', `<input type="text" name="insert" value="${esc(s.insert)}"/>`)}
          ${field('BSL', `<select name="bsl">${[1,2,3,4].map(n=>`<option value="${n}" ${s.bsl===n?'selected':''}>BSL-${n}</option>`).join('')}</select>`)}
          <label class="bst-check"><input type="checkbox" name="animal" ${s.animal?'checked':''}/> Trabajo con animales (BSL-N+ABSL)</label>
          <label class="bst-check"><input type="checkbox" name="plant" ${s.plant?'checked':''}/> Plantas transgénicas (BL-N-P)</label>
          <label class="bst-check"><input type="checkbox" name="largeScale" ${s.largeScale?'checked':''}/> Gran escala (>10 L)</label>
        </div>
        <div class="bst-actions">
          <button type="button" class="bst-btn primary" data-bst-go="gen">Generar protocolo</button>
          <button type="button" class="bst-btn" data-bst-go="dl">Descargar Markdown</button>
        </div>
        <div class="bst-output" data-bst-out></div>
      `, T_IBC_FORM.refs);
      const out = host.querySelector('[data-bst-out]');
      const collect = () => {
        ['title','pi','dept','organism','host','vector','insert','fund'].forEach(k => s[k] = host.querySelector(`[name=${k}]`).value);
        s.bsl = Number(host.querySelector('[name=bsl]').value);
        ['animal','plant','largeScale'].forEach(k => s[k] = host.querySelector(`[name=${k}]`).checked);
      };
      const md = () => {
        return `# IBC Protocol — ${s.title || '(sin título)'}\n\n` +
        `- **PI**: ${s.pi}\n- **Departamento**: ${s.dept}\n- **Funder**: ${s.fund}\n- **Generado**: ${new Date().toISOString()}\n\n` +
        `## Sistema biológico\n- Donador: ${s.organism}\n- Host: ${s.host}\n- Vector: ${s.vector}\n- Inserto: ${s.insert}\n\n` +
        `## Contención\n- Nivel: BSL-${s.bsl}${s.animal?' + ABSL':''}${s.plant?' + BL-P':''}${s.largeScale?' (gran escala)':''}\n\n` +
        `## Sección NIH aplicable\n- ${s.bsl>=3?'III-D-1 / III-D-3 (revisión IBC + NIH OBA)':s.bsl===2?'III-D / III-E':'III-F (exempt o III-E)'}\n\n` +
        `## Mecanismos de contención\n- Kill-switch / auxotrofía / firewall — cumplimentar.\n\n` +
        `## Plan de derrames y emergencias\n- Ver tool "Spill Response Builder".\n\n` +
        `## Formación y EPP\n- Ver tool "Selector EPP".\n\n` +
        `## Firmas\n- PI: __________________  Fecha: __________\n- BSO: _________________  Fecha: __________\n- IBC Chair: ___________  Fecha: __________\n`;
      };
      const gen = () => {
        collect(); saveState(T_IBC_FORM.id, s);
        appendAudit('IBC_PROTOCOL', { title: s.title, pi: s.pi, bsl: s.bsl });
        out.innerHTML = `<pre class="bst-pre">${esc(md())}</pre>`;
      };
      const dl = () => {
        collect();
        const blob = new Blob([md()], { type:'text/markdown' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `IBC-protocol-${Date.now()}.md`; a.click();
      };
      host.querySelector('[data-bst-go="gen"]').addEventListener('click', gen);
      host.querySelector('[data-bst-go="dl"]').addEventListener('click', dl);
      bindReset(host, T_IBC_FORM.id, () => T_IBC_FORM.render(host));
      gen();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 12 — Sequence pad: GC%, Tm Wallace, motifs riesgo
  // ════════════════════════════════════════════════════════════════════════
  const T_SEQPAD = {
    id: 'tSeqPad',
    label: 'Sequence pad biosafety',
    group: 'Secuencias',
    desc: 'Pega DNA/proteína: calcula GC%, Tm, ORFs, motivos de toxinas y huella sintética.',
    refs: 'iGEM Safety; SecureDNA',
    render(host) {
      const s = Object.assign({ seq:'' }, loadState(T_SEQPAD.id));
      host.innerHTML = shell(T_SEQPAD.id, 'Sequence pad biosafety', '', `
        ${field('Secuencia (DNA o aminoácidos)', `<textarea name="seq" rows="6" placeholder="ATG...">${esc(s.seq)}</textarea>`)}
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="calc">Analizar</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_SEQPAD.refs);
      const out = host.querySelector('[data-bst-out]');
      const calc = () => {
        s.seq = host.querySelector('[name=seq]').value.replace(/\s+/g,'').toUpperCase();
        saveState(T_SEQPAD.id, s);
        const len = s.seq.length;
        const isDNA = /^[ACGTN]+$/.test(s.seq);
        let report = '';
        if (!len) { out.innerHTML = '<div class="bst-empty">Vacío.</div>'; return; }
        if (isDNA) {
          const gc = (s.seq.match(/[GC]/g)||[]).length / len * 100;
          const at = (s.seq.match(/[AT]/g)||[]).length / len * 100;
          const tm = len < 14 ? 4*(s.seq.match(/[GC]/g)||[]).length + 2*(s.seq.match(/[AT]/g)||[]).length
                              : 64.9 + 41*((s.seq.match(/[GC]/g)||[]).length - 16.4) / len;
          // ORFs simples
          const orfs = [];
          for (let f=0; f<3; f++) {
            for (let i=f; i<len-3; i+=3) {
              if (s.seq.substr(i,3) === 'ATG') {
                for (let j=i+3; j<len-3; j+=3) {
                  const c = s.seq.substr(j,3);
                  if (c==='TAA'||c==='TAG'||c==='TGA') { orfs.push({ start:i+1, end:j+3, len:j+3-i, frame:f+1 }); break; }
                }
              }
            }
          }
          // Motifs riesgo (super-simple, demo)
          const motifs = [];
          if (/AAATAGCG/.test(s.seq)) motifs.push('Motivo similar a sitio de integración λ');
          if (/(GGAATTC){2,}/.test(s.seq)) motifs.push('Repeticiones EcoRI sospechosas');
          if (/GCGCGCGC/.test(s.seq)) motifs.push('Tracto GC altamente repetitivo');
          report = `
            <div class="bst-kpi-row">
              <div class="bst-kpi"><span>Long.</span><strong>${len} nt</strong></div>
              <div class="bst-kpi"><span>GC%</span><strong>${fmt(gc,1)}%</strong></div>
              <div class="bst-kpi"><span>AT%</span><strong>${fmt(at,1)}%</strong></div>
              <div class="bst-kpi"><span>Tm</span><strong>${fmt(tm,1)}°C</strong></div>
              <div class="bst-kpi"><span>ORFs</span><strong>${orfs.length}</strong></div>
            </div>
            ${orfs.length ? `<table class="bst-table"><thead><tr><th>Frame</th><th>Start</th><th>End</th><th>Length</th></tr></thead>
              <tbody>${orfs.slice(0,10).map(o=>`<tr><td>+${o.frame}</td><td>${o.start}</td><td>${o.end}</td><td>${o.len}</td></tr>`).join('')}</tbody></table>` : ''}
            ${motifs.length ? `<ul class="bst-list">${motifs.map(m=>`<li>⚠️ ${esc(m)}</li>`).join('')}</ul>` : '<div class="bst-note">Sin motivos de riesgo simples detectados.</div>'}
          `;
        } else {
          // Proteína
          const aa = s.seq.replace(/[^ACDEFGHIKLMNPQRSTVWY]/g,'').length;
          const charged = (s.seq.match(/[DEKR]/g)||[]).length;
          const hydrophobic = (s.seq.match(/[AILMFWVY]/g)||[]).length;
          const motifsTox = [];
          if (/RGD/.test(s.seq)) motifsTox.push('Motivo RGD (adhesión)');
          if (/KDEL$/.test(s.seq)) motifsTox.push('Señal de retención RE (KDEL) — chequear contexto');
          if (/CC.{1,4}CC/.test(s.seq)) motifsTox.push('Patrón knottin/cisteína (potencial toxina)');
          report = `
            <div class="bst-kpi-row">
              <div class="bst-kpi"><span>Aminoácidos</span><strong>${aa}</strong></div>
              <div class="bst-kpi"><span>Cargados</span><strong>${charged}</strong></div>
              <div class="bst-kpi"><span>Hidrofóbicos</span><strong>${hydrophobic}</strong></div>
            </div>
            ${motifsTox.length ? `<ul class="bst-list">${motifsTox.map(m=>`<li>⚠️ ${esc(m)}</li>`).join('')}</ul>` : '<div class="bst-note">Sin motifs de alerta básicos.</div>'}
          `;
        }
        appendAudit('SEQPAD_ANALYZE', { len, isDNA });
        out.innerHTML = report;
      };
      host.querySelector('[data-bst-go="calc"]').addEventListener('click', calc);
      bindReset(host, T_SEQPAD.id, () => T_SEQPAD.render(host));
      if (s.seq) calc();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 13 — Inventario de cepas / muestras (mini-LIMS)
  // ════════════════════════════════════════════════════════════════════════
  const T_INVENTORY = {
    id: 'tInventory',
    label: 'Inventario de cepas (mini-LIMS)',
    group: 'Cumplimiento',
    desc: 'Registro local de cepas, ubicación, RG, fecha de adquisición y responsable. Exporta CSV.',
    refs: 'CWA 15793, ISO 35001, FSAP 7 CFR 331',
    render(host) {
      const s = Object.assign({ items: [] }, loadState(T_INVENTORY.id));
      host.innerHTML = shell(T_INVENTORY.id, 'Mini-LIMS de cepas', '', `
        <div class="bst-grid-2">
          ${field('Nombre / strain', `<input type="text" name="name"/>`)}
          ${field('Risk Group', `<select name="rg"><option>1</option><option>2</option><option>3</option><option>4</option></select>`)}
          ${field('Ubicación', `<input type="text" name="loc" placeholder="Freezer-3 / Box-A2"/>`)}
          ${field('Responsable', `<input type="text" name="own"/>`)}
          ${field('Fecha adquisición', `<input type="date" name="date" value="${new Date().toISOString().slice(0,10)}"/>`)}
          ${field('Origen / lote', `<input type="text" name="src" placeholder="ATCC#, donante…"/>`)}
        </div>
        <div class="bst-actions">
          <button type="button" class="bst-btn primary" data-bst-go="add">+ Añadir entrada</button>
          <button type="button" class="bst-btn" data-bst-go="csv">Exportar CSV</button>
        </div>
        <div class="bst-output" data-bst-out></div>
      `, T_INVENTORY.refs);
      const out = host.querySelector('[data-bst-out]');
      const render = () => {
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Total cepas</span><strong>${s.items.length}</strong></div>
            <div class="bst-kpi"><span>RG-3+</span><strong>${s.items.filter(i=>Number(i.rg)>=3).length}</strong></div>
          </div>
          ${s.items.length===0?'<div class="bst-empty">Sin entradas.</div>':`
          <table class="bst-table">
            <thead><tr><th>#</th><th>Nombre</th><th>RG</th><th>Ubicación</th><th>Resp.</th><th>Fecha</th><th>Origen</th><th></th></tr></thead>
            <tbody>${s.items.map((it,i)=>`<tr>
              <td>${i+1}</td><td>${esc(it.name)}</td><td>${pill('RG-'+it.rg, Number(it.rg)>=3?'alert':Number(it.rg)===2?'warn':'safe')}</td>
              <td>${esc(it.loc)}</td><td>${esc(it.own)}</td><td>${esc(it.date)}</td><td>${esc(it.src)}</td>
              <td><button type="button" class="bst-btn-mini" data-rm="${i}">✕</button></td>
            </tr>`).join('')}</tbody>
          </table>`}
        `;
        out.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
          s.items.splice(Number(b.dataset.rm), 1); saveState(T_INVENTORY.id, s); render();
        }));
      };
      host.querySelector('[data-bst-go="add"]').addEventListener('click', () => {
        const it = {
          name: host.querySelector('[name=name]').value,
          rg: host.querySelector('[name=rg]').value,
          loc: host.querySelector('[name=loc]').value,
          own: host.querySelector('[name=own]').value,
          date: host.querySelector('[name=date]').value,
          src: host.querySelector('[name=src]').value,
        };
        if (!it.name) return;
        s.items.push(it); saveState(T_INVENTORY.id, s);
        appendAudit('INVENTORY_ADD', { name: it.name, rg: it.rg });
        render();
      });
      host.querySelector('[data-bst-go="csv"]').addEventListener('click', () => {
        const csv = ['name,rg,location,owner,date,source', ...s.items.map(i=>`"${i.name}",${i.rg},"${i.loc}","${i.own}",${i.date},"${i.src}"`)].join('\n');
        const blob = new Blob([csv], { type:'text/csv' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
        a.download = `strain-inventory-${Date.now()}.csv`; a.click();
      });
      bindReset(host, T_INVENTORY.id, () => T_INVENTORY.render(host));
      render();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 14 — Training tracker (CITI/BMBL)
  // ════════════════════════════════════════════════════════════════════════
  const T_TRAINING = {
    id: 'tTraining',
    label: 'Tracker de formación obligatoria',
    group: 'Cumplimiento',
    desc: 'Registra cursos CITI/BMBL/IATA, fecha de finalización y vencimiento; alerta caducados.',
    refs: 'OSHA 1910.1030, CITI Program, IATA category 6',
    render(host) {
      const s = Object.assign({ people: [] }, loadState(T_TRAINING.id));
      const COURSES = ['BBP/Bloodborne Pathogens','BSL-2 General','BSL-3 Specialized','Select Agent','rDNA NIH','IATA Cat 6','Animal ABSL-2','Spill Response'];
      host.innerHTML = shell(T_TRAINING.id, 'Tracker de formación', '', `
        <div class="bst-grid-2">
          ${field('Persona', `<input type="text" name="person"/>`)}
          ${field('Curso', `<select name="course">${COURSES.map(c=>`<option>${c}</option>`).join('')}</select>`)}
          ${field('Fecha completado', `<input type="date" name="done" value="${new Date().toISOString().slice(0,10)}"/>`)}
          ${field('Validez (meses)', `<input type="number" name="valid" value="12" step="1"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="add">+ Registrar</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_TRAINING.refs);
      const out = host.querySelector('[data-bst-out]');
      const render = () => {
        const today = Date.now();
        const enriched = s.people.map(p => {
          const exp = new Date(p.done); exp.setMonth(exp.getMonth() + p.valid);
          const days = Math.ceil((exp.getTime()-today)/(1000*60*60*24));
          return { ...p, expires: exp.toISOString().slice(0,10), days };
        });
        const expired = enriched.filter(p => p.days <= 0).length;
        const soon = enriched.filter(p => p.days > 0 && p.days <= 30).length;
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Registros</span><strong>${enriched.length}</strong></div>
            <div class="bst-kpi"><span>Caducados</span><strong>${pill(String(expired), expired?'alert':'safe')}</strong></div>
            <div class="bst-kpi"><span>Caducan ≤30d</span><strong>${pill(String(soon), soon?'warn':'safe')}</strong></div>
          </div>
          ${enriched.length===0?'<div class="bst-empty">Sin registros.</div>':`
          <table class="bst-table">
            <thead><tr><th>Persona</th><th>Curso</th><th>Completado</th><th>Caduca</th><th>Días</th><th></th></tr></thead>
            <tbody>${enriched.map((p,i)=>`<tr>
              <td>${esc(p.person)}</td><td>${esc(p.course)}</td><td>${p.done}</td><td>${p.expires}</td>
              <td>${pill(String(p.days), p.days<=0?'alert':p.days<=30?'warn':'safe')}</td>
              <td><button type="button" class="bst-btn-mini" data-rm="${i}">✕</button></td>
            </tr>`).join('')}</tbody>
          </table>`}
        `;
        out.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
          s.people.splice(Number(b.dataset.rm), 1); saveState(T_TRAINING.id, s); render();
        }));
      };
      host.querySelector('[data-bst-go="add"]').addEventListener('click', () => {
        const it = {
          person: host.querySelector('[name=person]').value,
          course: host.querySelector('[name=course]').value,
          done: host.querySelector('[name=done]').value,
          valid: Number(host.querySelector('[name=valid]').value),
        };
        if (!it.person) return;
        s.people.push(it); saveState(T_TRAINING.id, s);
        appendAudit('TRAINING_ADD', { person: it.person, course: it.course });
        render();
      });
      bindReset(host, T_TRAINING.id, () => T_TRAINING.render(host));
      render();
    }
  };

  // ════════════════════════════════════════════════════════════════════════
  //  TOOL 15 — Equipment validation log (BSC, autoclave, centrífuga)
  // ════════════════════════════════════════════════════════════════════════
  const T_EQUIP = {
    id: 'tEquipLog',
    label: 'Equipos · validación y certificación',
    group: 'Ingeniería',
    desc: 'BSC, autoclaves, centrífugas: fecha última certificación, próxima debida, indicadores biológicos.',
    refs: 'NSF/ANSI 49 (BSC), AAMI ST79 (autoclave), USP <797>',
    render(host) {
      const s = Object.assign({ items: [] }, loadState(T_EQUIP.id));
      const TYPES = ['BSC Class II','BSC Class III','Autoclave','Centrífuga refrigerada','Incubador CO₂','Cabina química','Anteroom presión'];
      host.innerHTML = shell(T_EQUIP.id, 'Equipos de bioseguridad', '', `
        <div class="bst-grid-2">
          ${field('Tipo', `<select name="type">${TYPES.map(t=>`<option>${t}</option>`).join('')}</select>`)}
          ${field('ID / serie', `<input type="text" name="id"/>`)}
          ${field('Última certificación', `<input type="date" name="last" value="${new Date().toISOString().slice(0,10)}"/>`)}
          ${field('Periodicidad (meses)', `<input type="number" name="period" value="12"/>`)}
          ${field('Indicador biológico (BI lot)', `<input type="text" name="bi" placeholder="G. stearothermophilus lot…"/>`)}
        </div>
        <div class="bst-actions"><button type="button" class="bst-btn primary" data-bst-go="add">+ Registrar equipo</button></div>
        <div class="bst-output" data-bst-out></div>
      `, T_EQUIP.refs);
      const out = host.querySelector('[data-bst-out]');
      const render = () => {
        const today = Date.now();
        const enriched = s.items.map(it => {
          const next = new Date(it.last); next.setMonth(next.getMonth() + it.period);
          const days = Math.ceil((next.getTime()-today)/(1000*60*60*24));
          return { ...it, next: next.toISOString().slice(0,10), days };
        });
        const overdue = enriched.filter(p => p.days <= 0).length;
        out.innerHTML = `
          <div class="bst-kpi-row">
            <div class="bst-kpi"><span>Equipos</span><strong>${enriched.length}</strong></div>
            <div class="bst-kpi"><span>Vencidos</span><strong>${pill(String(overdue), overdue?'alert':'safe')}</strong></div>
          </div>
          ${enriched.length===0?'<div class="bst-empty">Sin equipos registrados.</div>':`
          <table class="bst-table">
            <thead><tr><th>Tipo</th><th>ID</th><th>Última cert.</th><th>Próxima</th><th>Días</th><th>BI lot</th><th></th></tr></thead>
            <tbody>${enriched.map((p,i)=>`<tr>
              <td>${esc(p.type)}</td><td>${esc(p.id)}</td><td>${p.last}</td><td>${p.next}</td>
              <td>${pill(String(p.days), p.days<=0?'alert':p.days<=30?'warn':'safe')}</td><td>${esc(p.bi)}</td>
              <td><button type="button" class="bst-btn-mini" data-rm="${i}">✕</button></td>
            </tr>`).join('')}</tbody>
          </table>`}
        `;
        out.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
          s.items.splice(Number(b.dataset.rm), 1); saveState(T_EQUIP.id, s); render();
        }));
      };
      host.querySelector('[data-bst-go="add"]').addEventListener('click', () => {
        const it = {
          type: host.querySelector('[name=type]').value,
          id: host.querySelector('[name=id]').value,
          last: host.querySelector('[name=last]').value,
          period: Number(host.querySelector('[name=period]').value),
          bi: host.querySelector('[name=bi]').value,
        };
        if (!it.id) return;
        s.items.push(it); saveState(T_EQUIP.id, s);
        appendAudit('EQUIP_REGISTER', { type: it.type, id: it.id });
        render();
      });
      bindReset(host, T_EQUIP.id, () => T_EQUIP.render(host));
      render();
    }
  };

  // ── catálogo y exportación global ────────────────────────────────────────
  const TOOLS = [
    T_RISK, T_PPE, T_AUTOCLAVE, T_DISINFECT, T_IATA, T_SPILL, T_ACH,
    T_QMRA, T_AEROSOL, T_DURC_NSABB, T_IBC_FORM, T_SEQPAD, T_INVENTORY,
    T_TRAINING, T_EQUIP,
  ];

  global.BiosafetyTools = {
    TOOLS,
    byId(id) { return TOOLS.find(t => t.id === id); },
    mountInto(host, id) {
      const t = TOOLS.find(x => x.id === id);
      if (!t || !host) return;
      try { t.render(host); }
      catch (err) { host.innerHTML = `<div class="bst-empty">Error renderizando ${esc(id)}: ${esc(err.message || err)}</div>`; }
    },
  };

  console.log('[BiosafetyTools] cargadas', TOOLS.length, 'herramientas operativas');
})(window);
