(function (global) {
  'use strict';
  const C = global.TranslationalEvidenceCore;
  const sessions = new Map();
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const context = input => ({ scenarioId: String(input.scenarioId || ''), target: String(input.target || ''), disease: String(input.disease || '') });
  const identity = input => JSON.stringify(context(input));
  const pairMatches = (input, c) => c.target?.name === input.target && c.disease?.name === input.disease;
  function snapshot(input) {
    const saved = input.externalEvidence;
    if (!saved || JSON.stringify(saved.context) !== identity(input)) return null;
    try {
      const item = C.validate({format:'synbio-translational-evidence',version:1,cases:[saved.case]}).cases[0];
      if (item.hypothesis !== String(input.hypothesis || '')) {
        item.decision = 'pending';
        item.counterSearch = false;
        item.evidence.forEach(paper => { paper.stance = 'unclear'; });
      }
      item.hypothesis = String(input.hypothesis || '');
      item.model = String(input.model || '');
      return { context: context(input), case: item };
    } catch (_) { return null; }
  }
  function session(input) {
    const key = identity(input);
    if (!sessions.has(key)) sessions.set(key, { query: input.target || input.disease || '', literature: [input.target,input.disease].filter(Boolean).join(' AND '), hits:[], rows:[], papers:[], busy:false, message:'', error:'' });
    return sessions.get(key);
  }
  function caseFor(input) {
    const saved = snapshot(input);
    if (saved) return saved.case;
    return {...C.fresh(), title: input.scenarioName || 'Caso del Atlas', hypothesis: input.hypothesis || '', model: input.model || '', endpoint: input.biomarker || ''};
  }
  function gaps(item) {
    const missing = C.gaps(item);
    if (item.evidence.some(p => p.stance === 'unclear')) missing.push('Interpretar referencias pendientes');
    if (item.evidence.some(p => p.stance !== 'unclear' && !p.note)) missing.push('Documentar resultados y límites de las referencias clasificadas');
    return missing;
  }
  function button(s, action, label, index = '') {
    return `<button type="button" class="trans-btn" data-atlas-source="${action}" data-source-index="${index}" ${s.busy?'disabled':''}>${label}</button>`;
  }
  function render(input, surface) {
    const s = session(input), c = caseFor(input), pending = gaps(c);
    const counts = ['supports','challenges','unclear'].map(stance => c.evidence.filter(p => p.stance === stance).length);
    const controls = surface === 'evidencia';
    return `<section class="trans-source-workbench trans-column" data-atlas-sources="${esc(surface)}" data-source-context="${esc(identity(input))}">
      <div class="trans-card-title">${controls?'Fuentes conectadas al caso':'Revisión documental del caso'}</div>
      <p>Se conserva con este escenario: <strong>${esc(input.target)} · ${esc(input.disease)}</strong></p>
      <div class="trans-mini-metrics"><span>${counts[0]} a favor</span><span>${counts[1]} en contra</span><span>${counts[2]} pendientes de interpretar</span><span>${pending.length} puntos por documentar</span></div>
      <p role="status" class="trans-source-status">${esc(s.busy?'Consultando fuente…':s.error||s.message)}</p>
      ${controls?`<details open><summary>Identificar entidades y consultar asociaciones · Open Targets</summary>
        <div class="trans-controls compact"><label class="trans-field wide"><span>Buscar diana o enfermedad</span><input data-source-field="query" value="${esc(s.query)}" maxlength="300"></label>${button(s,'entities','Buscar entidades')}</div>
        <div class="trans-link-row">${s.hits.map((hit,i)=>button(s,'entity',`${esc(hit.name)} · ${hit.entity==='target'?'diana':'enfermedad'} · ${esc(hit.id)}`,i)).join('')}</div>
        <p>Diana confirmada: <strong>${esc(c.target?.name||'pendiente')}</strong> ${esc(c.target?.id||'')}<br>Enfermedad confirmada: <strong>${esc(c.disease?.name||'pendiente')}</strong> ${esc(c.disease?.id||'')}</p>
        ${c.target && c.disease && !pairMatches(input,c)?`<p>Aplica los nombres identificados al caso antes de incorporar referencias. Esto actualizará su diana y enfermedad.</p>${button(s,'apply-pair','Aplicar pareja identificada al caso')}`:''}
        <div class="trans-link-row">${button(s,'associations','Consultar dianas de la enfermedad')}${button(s,'protein','Resolver proteína para Fold Studio')}</div>
        ${s.rows.length?`<div class="trans-source-scroll"><table class="trans-target-table"><thead><tr><th>Diana</th><th>Score del proveedor</th><th>Fuentes</th></tr></thead><tbody>${s.rows.map((row,i)=>`<tr><td>${button(s,'association',esc(row.target.approvedSymbol),i)}</td><td>${Number(row.score).toFixed(3)}</td><td>${row.datasourceScores.length}</td></tr>`).join('')}</tbody></table></div><small>Primeras ${s.rows.length} de ${s.total} asociaciones. Una diana ausente en esta página puede tener evidencia en otras páginas.</small>`:''}
      </details>`:''}
      ${c.association?`<article class="trans-next-card"><strong>Open Targets · ${esc(c.target.name)} / ${esc(c.disease.name)} · ${c.association.score.toFixed(3)}</strong><span>Consulta: ${esc(c.association.retrievedAt)}</span><div class="trans-mini-metrics">${c.association.sources.map(source=>`<span>${esc(source.id)}: ${source.score.toFixed(3)}</span>`).join('')}</div><small>Score de asociación del proveedor; no equivale a eficacia ni sustituye la revisión científica.</small></article>`:''}
      ${controls?`<details open><summary>Literatura y contraste · Europe PMC</summary>
        <label class="trans-field"><span>Consulta editable</span><input data-source-field="literature" value="${esc(s.literature)}" maxlength="500"></label>
        <div class="trans-link-row">${button(s,'papers','Buscar publicaciones')}${button(s,'negative','Preparar búsqueda de resultados negativos')}</div>
        <small>Se envía esta consulta al proveedor al buscar. Los resultados se interpretan manualmente.</small>
        <div class="trans-paper-list trans-source-scroll">${s.papers.map((paper,i)=>`<article class="trans-paper"><div><strong>${esc(paper.title)}</strong><span>${esc(paper.year)} · ${esc(paper.authors)}</span></div><div class="trans-paper-actions"><a href="${esc(paper.url)}" target="_blank" rel="noopener">Fuente</a>${button(s,'add','Guardar referencia',i)}</div></article>`).join('')}</div>
      </details>
      <details ${c.evidence.length?'open':''}><summary>Libro de evidencia · ${c.evidence.length} referencias</summary>
        ${c.evidence.map((paper,i)=>`<article class="trans-note-card"><strong><a href="${esc(paper.url)}" target="_blank" rel="noopener">${esc(paper.title)}</a></strong><p>${esc(paper.year)} · ${esc(paper.retrievedAt)}<br>Consulta: ${esc(paper.query)}</p><label class="trans-field"><span>Interpretación del investigador</span><select data-source-paper="stance" data-source-index="${i}">${[['unclear','Pendiente / inconclusa'],['supports','Apoya la hipótesis'],['challenges','Cuestiona la hipótesis']].map(([value,label])=>`<option value="${value}" ${paper.stance===value?'selected':''}>${label}</option>`).join('')}</select></label><label class="trans-field"><span>Resultado, contexto y limitaciones</span><textarea data-source-paper="note" data-source-index="${i}" maxlength="2000">${esc(paper.note)}</textarea></label>${button(s,'queue','Llevar a cola de papers',i)} ${button(s,'remove','Quitar referencia',i)}</article>`).join('')||'<p>Guarda publicaciones para fundamentar este caso.</p>'}
      </details>`:`<details><summary>Referencias revisadas · ${c.evidence.length}</summary><div class="trans-paper-list">${c.evidence.map(p=>`<article class="trans-paper"><div><strong><a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.title)}</a></strong><span>${esc(({supports:'A favor',challenges:'En contra',unclear:'Pendiente'})[p.stance])} · ${esc(p.note||'Sin comentario')}</span></div></article>`).join('')}</div></details>`}
      ${controls?`<label class="trans-field"><span>Readout y criterio de decisión verificable</span><textarea data-source-case="endpoint" maxlength="500">${esc(c.endpoint)}</textarea></label>
      <label><input type="checkbox" data-source-case="counterSearch" ${c.counterSearch?'checked':''}> He revisado evidencia contraria y resultados negativos</label>
      <label class="trans-field"><span>Justificación documentada</span><textarea data-source-case="rationale" maxlength="2000">${esc(c.rationale)}</textarea></label>
      <label class="trans-field"><span>Decisión del investigador</span><select data-source-case="decision">${[['pending','Pendiente'],['advance','Priorizar investigación'],['hold','Mantener en revisión'],['stop','Pausar hipótesis']].map(([value,label])=>`<option value="${value}" ${c.decision===value?'selected':''}>${label}</option>`).join('')}</select></label>`:`<p><strong>${esc(({pending:'Decisión pendiente',advance:'Priorizar investigación',hold:'Mantener en revisión',stop:'Pausar hipótesis'})[c.decision])}</strong> · ${esc(c.rationale||'Justificación pendiente')}<br>Readout y criterio: ${esc(c.endpoint||'pendiente')}</p>${button(s,'review','Revisar evidencia y decisión')}`}
      <p data-source-gaps>${esc(pending.length?'Por documentar: '+pending.join(' · '):'Campos documentados. Requiere valoración científica del equipo.')}</p>
      <div class="trans-link-row">${button(s,'dossier','Exportar expediente con fuentes')}${button(s,'csv','Exportar referencias CSV')}${button(s,'map','Registrar revisión en Mapa Vivo')}${s.protein?button(s,'fold',`Abrir ${esc(s.protein)} en Fold Studio`):''}</div>
      <small>La evidencia y la decisión se guardan con el escenario. Los scores de planificación del Atlas conservan su significado; esta revisión documental tiene trazabilidad independiente.</small>
    </section>`;
  }
  async function request(url, body, signal) {
    if (global.synbio?.fetchUrl) {
      const result = await global.synbio.fetchUrl(url, {method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body),timeout:30000,maxBytes:3000000});
      if (result.success===false || result.status>=400) throw Error(result.error||`HTTP ${result.status}`);
      return JSON.parse(result.body);
    }
    const result = await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body),signal});
    if (!result.ok) throw Error(`HTTP ${result.status}`);
    const text = await result.text();
    if(text.length>3000000) throw Error('Respuesta demasiado grande.');
    return JSON.parse(text);
  }
  async function graphql(query, variables, signal) {
    const result=await request('https://api.platform.opentargets.org/api/v4/graphql',{query,variables},signal);
    if(result.errors?.length) throw Error(result.errors.map(e=>e.message).join(' ').slice(0,400));
    return result.data;
  }
  function download(name, text, type) {
    const url=URL.createObjectURL(new Blob([text],{type})), a=document.createElement('a');
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function markdown(input) {
    const saved=snapshot(input);
    if(!saved)return '';
    const c=saved.case;
    return '\n\n## Revisión documental con fuentes\n'+
      `- Diana: ${c.target?.name||'pendiente'} (${c.target?.id||'sin ID'})\n- Enfermedad: ${c.disease?.name||'pendiente'} (${c.disease?.id||'sin ID'})\n`+
      `- Decisión del investigador: ${c.decision}\n- Justificación: ${c.rationale||'pendiente'}\n- Readout y criterio: ${c.endpoint||'pendiente'}\n`+
      (c.association?`- Asociación Open Targets: ${c.association.score} · consulta ${c.association.retrievedAt}\n`:'')+
      c.evidence.map(p=>`- [${p.title}](${p.url}) · ${p.year} · ${p.stance}\n  Consulta: ${p.query} · recuperado ${p.retrievedAt}\n  Resultado y límites: ${p.note||'pendiente'}`).join('\n')+
      '\n- Por documentar: '+(gaps(c).join('; ')||'campos documentados; requiere revisión científica')+'\n';
  }
  function bind(panel, input, save, actions = {}) {
    const root=panel.querySelector('[data-atlas-sources]');
    if(!root)return;
    const id=identity(input), surface=root.dataset.atlasSources, s=session(input);
    let c=caseFor(input);
    const mounted=()=>panel.querySelector('[data-atlas-sources]');
    const valid=()=>identity(input)===id && panel.isConnected && mounted()?.dataset.sourceContext===id;
    const commit=()=>{
      if(!valid())return;
      input.externalEvidence={context:context(input),case:c};
      save();
    };
    const refresh=()=>{
      if(!valid())return;
      mounted().outerHTML=render(input,mounted().dataset.atlasSources);
      bind(panel,input,save,actions);
    };
    async function run(job) {
      if(s.busy)return;
      s.busy=true;s.error='';s.message='';
      const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),30000);
      // Keep the mounted root while the request runs, so stale results cannot enter another case.
      root.querySelectorAll('button,input,select,textarea').forEach(el=>el.disabled=true);
      root.querySelector('[role="status"]').textContent='Consultando fuente…';
      try { await job(controller.signal); if(valid())commit(); }
      catch(error){s.error=error.name==='AbortError'?'Sin respuesta en 30 s. Puedes reintentar.':error.message;}
      finally {clearTimeout(timer);s.busy=false;refresh();}
    }
    root.addEventListener('input',event=>{
      const el=event.target;
      if(el.dataset.sourceField)s[el.dataset.sourceField]=el.value;
      if(el.dataset.sourceCase && el.type!=='checkbox'){c[el.dataset.sourceCase]=el.value;commit();}
      if(el.dataset.sourcePaper && c.evidence[Number(el.dataset.sourceIndex)]){c.evidence[Number(el.dataset.sourceIndex)][el.dataset.sourcePaper]=el.value;commit();}
      const label=root.querySelector('[data-source-gaps]');
      const pending=gaps(c);label.textContent=pending.length?'Por documentar: '+pending.join(' · '):'Campos documentados. Requiere valoración científica del equipo.';
    });
    root.addEventListener('change',event=>{
      const el=event.target;
      if(el.dataset.sourceCase){c[el.dataset.sourceCase]=el.type==='checkbox'?el.checked:el.value;commit();}
      if(el.dataset.sourcePaper){c.evidence[Number(el.dataset.sourceIndex)][el.dataset.sourcePaper]=el.value;commit();}
      if(el.type==='checkbox'||el.tagName==='SELECT')refresh();
    });
    root.addEventListener('click',event=>{
      const el=event.target.closest('[data-atlas-source]');if(!el||s.busy)return;
      const action=el.dataset.atlasSource,index=Number(el.dataset.sourceIndex);
      s.error='';s.message='';
      try {
        if(action==='review'){panel.querySelector('[data-trans-tab="evidencia"]')?.click();return;}
        if(action==='entities')return run(async signal=>{
          if(!s.query.trim())throw Error('Introduce una diana o enfermedad.');
          const data=await graphql('query($q:String!){search(queryString:$q,entityNames:["target","disease"],page:{index:0,size:12}){hits{id name entity}}}',{q:s.query},signal);
          s.hits=data.search?.hits||[];s.message=s.hits.length?'Selecciona la entidad exacta del caso.':'Sin resultados.';
        });
        if(action==='entity'){
          const hit=s.hits[index];C.changeEntity(c,hit.entity,hit);s.rows=[];s.protein='';
        }
        if(action==='apply-pair'){
          if(!c.target || !c.disease || !actions.applyPair)throw Error('Identifica ambas entidades.');
          const next = {...input,target:c.target.name,disease:c.disease.name};
          sessions.set(identity(next),s);
          actions.applyPair(c);return;
        }
        if(action==='associations')return run(async signal=>{
          if(!c.disease)throw Error('Identifica primero la enfermedad en Open Targets.');
          const data=await graphql('query($id:String!){disease(efoId:$id){associatedTargets(page:{index:0,size:25}){count rows{score target{id approvedSymbol} datasourceScores{id score}}}}}',{id:c.disease.id},signal);
          s.rows=data.disease?.associatedTargets?.rows||[];s.total=data.disease?.associatedTargets?.count||0;s.date=new Date().toISOString();
          s.message=`Open Targets: ${s.rows.length} de ${s.total} dianas. Selecciona la que corresponde al caso.`;
        });
        if(action==='association'){
          const row=s.rows[index];C.changeEntity(c,'target',{id:row.target.id,name:row.target.approvedSymbol});
          c.association={targetId:c.target.id,diseaseId:c.disease.id,score:row.score,sources:row.datasourceScores,retrievedAt:s.date};s.protein='';
        }
        if(action==='negative'){s.literature=`(${[input.target,input.disease].filter(Boolean).join(' AND ')}) AND (negative OR null OR failed OR replication)`;s.message='Consulta preparada. Ejecútala y revisa la relevancia de los resultados.';}
        if(action==='papers')return run(async signal=>{
          if(!s.literature.trim())throw Error('Introduce la consulta de literatura.');
          const query=s.literature;
          const data=await request('https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=25&query='+encodeURIComponent(query),null,signal);
          s.papers=(data.resultList?.result||[]).map(p=>({key:`${p.source}:${p.id}`,title:p.title,year:p.pubYear,authors:p.authorString||'',url:`https://europepmc.org/article/${encodeURIComponent(p.source)}/${encodeURIComponent(p.id)}`,query,retrievedAt:new Date().toISOString(),stance:'unclear',note:''}));
          s.message=`Europe PMC: ${data.hitCount||0} publicaciones; se muestran ${s.papers.length}.`;
        });
        if(action==='add'){
          if(!c.target||!c.disease)throw Error('Confirma diana y enfermedad antes de guardar evidencia.');
          if(!pairMatches(input,c))throw Error('Aplica primero la pareja identificada al caso.');
          if(c.evidence.some(p=>p.key===s.papers[index].key))throw Error('La referencia ya está guardada.');
          if(c.evidence.length>=100)throw Error('Límite de 100 referencias por caso.');
          c.evidence.push({...s.papers[index]});s.message='Referencia guardada con consulta, enlace y fecha en este escenario.';
        }
        if(action==='remove')c.evidence.splice(index,1);
        if(action==='queue'){
          if(!actions.queue)throw Error('La cola de papers no está disponible.');
          commit();actions.queue(c.evidence[index]);return;
        }
        if(action==='protein')return run(async signal=>{
          if(!c.target)throw Error('Identifica primero la diana.');
          const data=await graphql('query($id:String!){target(ensemblId:$id){proteinIds{id source}}}',{id:c.target.id},signal);
          s.protein=data.target?.proteinIds?.find(p=>p.source==='uniprot_swissprot')?.id||data.target?.proteinIds?.find(p=>/uniprot/i.test(p.source))?.id||'';
          s.message=s.protein?`UniProt: ${s.protein}. Puedes abrirlo en Fold Studio.`:'Sin identificador UniProt en el proveedor.';
        });
        if(action==='fold'){global._synbioAPI.openSidebarPanel('fold-studio');global.FoldStudioWorkbench.predict(s.protein);return;}
        if(action==='map'){
          if(!pairMatches(input,c))throw Error('Identifica y aplica primero la pareja del caso.');
          if(!global.ProgramMapWorkbench?.recordComputation)throw Error('Mapa Vivo no está disponible.');
          global.ProgramMapWorkbench.recordComputation({kind:'evidence',title:`Atlas · ${input.scenarioName||input.target}`,detail:`${input.hypothesis}\nDecisión: ${c.decision}. ${c.rationale}`,payload:{context:context(input),case:JSON.parse(JSON.stringify(c)),gaps:gaps(c)}});
          s.message='Revisión registrada con contexto y fuentes en Mapa Vivo.';
        }
        if(action==='dossier')download('atlas-expediente.json',JSON.stringify({format:'synbio-atlas-dossier',version:1,exportedAt:new Date().toISOString(),scenario:{...context(input),name:input.scenarioName,hypothesis:input.hypothesis,model:input.model,biomarker:input.biomarker,intervention:input.intervention},evidence:{format:'synbio-translational-evidence',version:1,cases:[c]},pending:gaps(c)},null,2),'application/json');
        if(action==='csv'){
          const quote=value=>{const t=String(value??'');return '"'+(/^\s*[=+@-]/.test(t)?"'":'')+t.replace(/"/g,'""')+'"';};
          download('atlas-referencias.csv',[['title','year','url','query','retrieved_at','stance','note'],...c.evidence.map(p=>[p.title,p.year,p.url,p.query,p.retrievedAt,p.stance,p.note])].map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv');
        }
        commit();refresh();
      } catch(error){s.error=error.message;refresh();}
    });
  }
  global.TranslationalAtlasSources={render,bind,snapshot,gaps,markdown};
})(window);
