(function(global){
  'use strict';
  const A=global.CellForgeAnalysisCore,C=global.CellForgeCore;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt=v=>Number.isFinite(v)?v.toLocaleString('es-ES',{maximumFractionDigits:5}):'—';
  function mount(root,landscape,model,view,callbacks){
    if(!root)return null;
    const atlas=landscape?.result;
    if(!atlas){root.innerHTML='<span class="cfc-overline">NAVEGADOR DE DECISIONES</span><h3>De un paisaje a una elección.</h3><p>Calcula un paisaje para explorar umbrales, frentes de Pareto y rutas entre estados. Las comparaciones se construyen con muestras de la misma exploración.</p>';return null;}
    if(view.decision?.fingerprint!==atlas.inputFingerprint){
      const values=atlas.cells.filter(p=>p.result.status==='optimal').map(p=>p.result.objective),best=Math.max(...values),worst=Math.min(...values);
      view.decision={fingerprint:atlas.inputFingerprint,target:values.length?Number((best-.3*(best-worst)).toPrecision(8)):0,directions:{x:'min',y:'min',w:'min'},a:null,b:null,mode:'shortest',overlay:'frontier',route:null};
    }
    const d=view.decision;let current=null;
    function recalculate(){d.summary=A.analyze(atlas,d.target,d.directions);d.comparison=Number.isInteger(d.a)&&Number.isInteger(d.b)?A.compare(model,atlas,d.a,d.b):null;d.route=Number.isInteger(d.a)&&Number.isInteger(d.b)?A.route(atlas,d.a,d.b,d.target,d.mode):null;}
    const caption=index=>Number.isInteger(index)?`Capa ${atlas.cells[index].layer+1} · ${atlas.cells[index].i+1}, ${atlas.cells[index].j+1}`:'Sin fijar';
    function render(){
      const summary=d.summary,comparison=d.comparison,route=d.route;
      root.innerHTML=`<span class="cfc-overline">NAVEGADOR DE DECISIONES</span><h3>Transiciones, compromisos y rutas.</h3>
        <label>Objetivo mínimo · ${esc(atlas.unit)}<input data-cfa-target type="number" step="any" value="${d.target}"></label>
        <div class="cfa-kpis"><article><b>${summary.accepted}/${summary.total}</b><small>cumplen el umbral</small></article><article><b>${summary.pareto.length}</b><small>muestras Pareto</small></article><article><b>${summary.boundaries.filter(b=>b.kind!=='unknown').length}</b><small>transiciones vecinas</small></article><article><b>${summary.errors}</b><small>errores numéricos</small></article></div>
        <label>Resaltar en el paisaje<select data-cfa-overlay>${[['none','Flujos y objetivo'],['frontier','Transiciones de la malla'],['pareto','Frente de Pareto'],['route','Ruta A → B']].map(([v,l])=>`<option value="${v}" ${v===d.overlay?'selected':''}>${l}</option>`).join('')}</select></label>
        <details><summary>Direcciones del compromiso de Pareto</summary><p>El objetivo se maximiza. Declara el sentido deseado para cada parámetro; no se presume que más actividad o recursos sea mejor.</p>${['x','y',...(atlas.parameters.w?['w']:[])].map(key=>`<label>${esc(atlas.parameters[key].label)}<select data-cfa-direction="${key}">${[['min','Menor valor'],['max','Mayor valor'],['ignore','Ignorar este parámetro']].map(([v,l])=>`<option value="${v}" ${d.directions[key]===v?'selected':''}>${l}</option>`).join('')}</select></label>`).join('')}</details>
        <p data-cfa-current>Selecciona una muestra del paisaje para fijarla.</p><div class="cfc-actions"><button data-cfa="pin-a">Fijar muestra A</button><button data-cfa="pin-b">Fijar muestra B</button></div>
        <div class="cfa-pins"><button data-cfa="goto-a" ${!Number.isInteger(d.a)?'disabled':''}><b>A</b><span>${esc(caption(d.a))}<small>${Number.isInteger(d.a)?fmt(atlas.cells[d.a].result.objective)+' '+esc(atlas.unit):''}</small></span></button><button data-cfa="goto-b" ${!Number.isInteger(d.b)?'disabled':''}><b>B</b><span>${esc(caption(d.b))}<small>${Number.isInteger(d.b)?fmt(atlas.cells[d.b].result.objective)+' '+esc(atlas.unit):''}</small></span></button></div>
        ${comparison?`<div class="cfa-comparison"><strong>Δ objetivo B − A: ${fmt(comparison.delta)} ${esc(atlas.unit)}</strong><p>${comparison.changed} flujos cambian · ${comparison.reversed} invierten su sentido.</p><div class="cfa-deltas">${comparison.rows.filter(r=>Math.abs(r.delta)>1e-8).slice(0,6).map(r=>`<div><span>${esc(r.id)}</span><b class="${r.delta<0?'negative':'positive'}">${r.delta>0?'+':''}${fmt(r.delta)}</b><small>${esc(r.unit)}</small></div>`).join('')}</div><p>${esc(comparison.note)}</p><button data-cfa="compare" ${comparison.delta===null?'disabled':''}>Ver cambio A → B en la red 3D</button></div>`:''}
        <label>Buscar itinerario<select data-cfa-route-mode><option value="shortest" ${d.mode==='shortest'?'selected':''}>Menos pasos de malla</option><option value="smooth" ${d.mode==='smooth'?'selected':''}>Penalizar cambios del objetivo</option></select></label>
        <div class="cfa-route-status" role="status">${route?route.status==='found'?`Ruta de ${route.steps} pasos · mínimo ${fmt(route.minObjective)} ${esc(atlas.unit)}<p>${esc(route.note)}</p>`:esc(route.reason):'Fija A y B para buscar una ruta entre muestras vecinas que cumplan el umbral.'}</div>
        <div class="cfc-actions"><button data-cfa="play-route" ${route?.status!=='found'?'disabled':''}>Recorrer ruta A → B</button><button data-cfa="clear">Limpiar A / B</button></div>
        <details><summary>Estados destacados y auditoría de la malla</summary><p>${summary.optimal} óptimos · ${summary.infeasible} incompatibles · ${summary.errors} errores · ${summary.unbounded} ilimitados.</p><p>Mayor salto entre vecinos: ${fmt(summary.jump?.delta)} ${esc(atlas.unit)}.</p>${summary.ranked.slice(0,4).map(r=>`<button class="cfa-ranked" data-cfa="goto" data-index="${r.index}">${esc(caption(r.index))} · ${fmt(r.objective)}<small>Distancia a muestra excluida: ${r.margin===null?'no determinada':r.margin+' pasos'}</small></button>`).join('')}<p>El margen describe solo las muestras calculadas y no es una probabilidad ni garantiza estados intermedios.</p></details>
        <div class="cfc-actions"><button data-cfa="export">Exportar decisión y entradas</button><button data-cfa="record">Registrar decisión en Mapa Vivo</button></div><p class="cfa-error" role="alert"></p>`;
      selected(current);callbacks.changed();
    }
    function selected(index){current=Number.isInteger(index)?index:null;root.querySelectorAll('[data-cfa="pin-a"],[data-cfa="pin-b"]').forEach(b=>b.disabled=current===null);const p=current===null?null:atlas.cells[current];root.querySelector('[data-cfa-current]').textContent=p?`Actual: ${caption(current)} · ${p.result.status==='optimal'?fmt(p.result.objective)+' '+atlas.unit:p.result.status}`:'La ejecución activa no es una muestra fijada: selecciona un punto para usar A / B.';}
    function report(){return {format:'cellforge-decision',version:1,exportedAt:new Date().toISOString(),exploration:{snapshot:C.clone(landscape.snapshot),parameters:C.clone(atlas.parameters)},inputFingerprint:atlas.inputFingerprint,model:model.id,objective:landscape.snapshot.config.objective,unit:atlas.unit,decision:C.clone(d),notes:['Decisión sobre una malla calculada; no demuestra resultados experimentales.','Las rutas conectan estados discretos y no verifican estados intermedios.']};}
    const controller=new AbortController();
    root.addEventListener('change',event=>{event.stopPropagation();const el=event.target;try{
      if(el.hasAttribute('data-cfa-target')){if(!el.value.trim()||!Number.isFinite(Number(el.value)))throw Error('El umbral necesita un número.');d.target=Number(el.value);}
      if(el.dataset.cfaDirection)d.directions[el.dataset.cfaDirection]=el.value;
      if(el.hasAttribute('data-cfa-overlay'))d.overlay=el.value;
      if(el.hasAttribute('data-cfa-route-mode'))d.mode=el.value;
      callbacks.stop();recalculate();render();
    }catch(error){root.querySelector('.cfa-error').textContent=error.message;}},{signal:controller.signal});
    root.addEventListener('click',event=>{event.stopPropagation();const button=event.target.closest('[data-cfa]');if(!button)return;const action=button.dataset.cfa;try{if(['pin-a','pin-b','clear'].includes(action))callbacks.stop();
      if(action==='pin-a'&&current!==null)d.a=current;if(action==='pin-b'&&current!==null)d.b=current;
      if(action==='clear'){d.a=null;d.b=null;d.route=null;}
      if(action==='goto-a'&&Number.isInteger(d.a))callbacks.goto(d.a);
      if(action==='goto-b'&&Number.isInteger(d.b))callbacks.goto(d.b);
      if(action==='goto')callbacks.goto(Number(button.dataset.index));
      if(action==='compare'&&d.comparison&&d.comparison.delta!==null)callbacks.compare(d.a,d.b);
      if(action==='play-route'&&d.route?.status==='found'){d.overlay='route';callbacks.play(d.route.indices);}
      if(action==='export')callbacks.export(report());if(action==='record')callbacks.record(report());
      recalculate();render();
    }catch(error){root.querySelector('.cfa-error').textContent=error.message;}},{signal:controller.signal});
    recalculate();render();
    return {selected,dispose:()=>controller.abort()};
  }
  global.CellForgeAnalysisPanel={mount};
})(window);
