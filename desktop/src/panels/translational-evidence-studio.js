(function (global) {
  'use strict';
  const C = global.TranslationalEvidenceCore;
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const KEY = 'synbio.atlas.evidence.v1';
  const state = { project: { format: 'synbio-translational-evidence', version: 1, cases: [C.fresh()] }, active: 0, query: '', hits: [], papers: [], associations: [], protein: '', busy: false, error: '', notice: '', controller: null };
  try { const saved = localStorage.getItem(KEY); if (saved) state.project = C.validate(JSON.parse(saved)); } catch (_) { state.notice = 'El proyecto guardado no pudo restaurarse. Puedes importar un expediente exportado.'; }
  const current = () => state.project.cases[state.active];
  const root = () => document.getElementById('teRoot');
  function persist() { try { localStorage.setItem(KEY, JSON.stringify(C.validate(state.project))); } catch (error) { state.error = `No se pudo guardar localmente: ${error.message}`; } }
  async function request(url, body) {
    if (global.synbio?.fetchUrl) {
      const response = await global.synbio.fetchUrl(url, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type':'application/json' } : {}, body: body && JSON.stringify(body), timeout: 30000, maxBytes: 3000000 });
      if (response.success === false || response.status >= 400) throw new Error(response.error || `HTTP ${response.status}`);
      return JSON.parse(response.body);
    }
    const response = await fetch(url, { method: body ? 'POST' : 'GET', headers: body ? { 'Content-Type':'application/json' } : {}, body: body && JSON.stringify(body), signal: state.controller.signal });
    if (!response.ok) throw new Error(`El proveedor respondió HTTP ${response.status}.`);
    const text = await response.text(); if (text.length > 3000000) throw new Error('Respuesta demasiado grande.'); return JSON.parse(text);
  }
  async function graphql(query, variables) {
    const data = await request('https://api.platform.opentargets.org/api/v4/graphql', { query, variables });
    if (data.errors?.length) throw new Error(data.errors.map(e=>e.message).join(' ').slice(0,400));
    return data.data;
  }
  async function run(job) {
    if (state.busy) return;
    state.busy = true; state.error = ''; state.notice = ''; state.controller = new AbortController();
    const timer = setTimeout(()=>state.controller.abort(),30000); render();
    try { await job(); persist(); } catch(error) { state.error = error.name === 'AbortError' ? 'Consulta cancelada o sin respuesta en 30 s.' : error.message; }
    finally { clearTimeout(timer); state.busy = false; render(); }
  }
  function button(id,label,index='') { return `<button data-te="${id}" data-index="${index}" ${state.busy?'disabled':''}>${label}</button>`; }
  function render() {
    if (!root()) return;
    const c = current(); const pending = C.gaps(c); const scroll = root().querySelector('main')?.scrollTop || 0;
    root().innerHTML = `<header><div><small>SYNBIO STUDIO / INVESTIGACIÓN CON FUENTES</small><h2>Atlas Translacional · Evidence Studio</h2></div><div class="te-actions">${button('legacy','Atlas de escenarios')}${button('close','Cerrar')}</div></header><main>
      <section class="te-hero"><h1>De una asociación a una hipótesis revisable.</h1><p>Identifica entidades, contrasta literatura y conserva por qué avanza o se pausa cada caso.</p><div class="te-actions"><label>Caso<select id="teCase">${state.project.cases.map((item,i)=>`<option value="${i}" ${i===state.active?'selected':''}>${esc(item.title)}</option>`).join('')}</select></label>${button('new','Nuevo caso')}${button('export','Exportar proyecto')}${button('import','Importar proyecto')}</div></section>
      <p class="te-status" role="status">${esc(state.busy?'Consultando proveedor…':state.error||state.notice)}</p>
      <div class="te-grid"><section><h3>1 · Definir el caso</h3><div class="te-fields">${[['title','Nombre del caso'],['hypothesis','Hipótesis y mecanismo a contrastar'],['endpoint','Readout y criterio de decisión'],['model','Modelo de validación previsto']].map(([key,label])=>`<label>${label}<textarea data-case-field="${key}" rows="${key==='title'?1:2}" maxlength="2000">${esc(c[key])}</textarea></label>`).join('')}</div>
      <div class="te-actions"><span>Diana: <b>${esc(c.target?.name||'sin seleccionar')}</b></span><span>Enfermedad: <b>${esc(c.disease?.name||'sin seleccionar')}</b></span></div><label>Buscar entidad en Open Targets<input id="teQuery" value="${esc(state.query)}" placeholder="Símbolo de gen o enfermedad" maxlength="300"></label><div class="te-actions">${button('search','Buscar entidades')}${button('associations','Consultar dianas de la enfermedad')}</div>
      <div class="te-list">${state.hits.map((hit,i)=>button('entity',`${esc(hit.name)} · ${esc(hit.entity)} · ${esc(hit.id)}`,i)).join('')}</div><p>La búsqueda externa se envía al proveedor al pulsar el botón.</p></section>
      <section><h3>2 · Asociaciones publicadas por Open Targets</h3>${c.association?`<p><b>${c.association.score.toFixed(3)}</b> · score del proveedor para esta pareja<br>Descargado ${esc(c.association.retrievedAt)}</p><div class="te-list">${c.association.sources.map(s=>`<div>${esc(s.id)} <b>${Number(s.score).toFixed(3)}</b></div>`).join('')}</div>`:'<p>Selecciona una enfermedad y consulta sus primeras 25 dianas. Elige una fila para conservar la asociación en el caso.</p>'}
      <p>El score expresa asociación según los datos del proveedor. Su interpretación requiere revisar las fuentes.</p><div class="te-actions">${c.target?`<a href="https://platform.opentargets.org/target/${encodeURIComponent(c.target.id)}" target="_blank" rel="noopener">Diana en Open Targets</a>`:''}${c.disease?`<a href="https://platform.opentargets.org/disease/${encodeURIComponent(c.disease.id)}" target="_blank" rel="noopener">Enfermedad en Open Targets</a>`:''}</div><div class="te-table"><table><thead><tr><th>Diana</th><th>Score</th><th>Fuentes</th></tr></thead><tbody>${state.associations.map((row,i)=>`<tr><td>${button('target',esc(row.target.approvedSymbol),i)}</td><td>${Number(row.score).toFixed(3)}</td><td>${row.datasourceScores?.length||0}</td></tr>`).join('')}</tbody></table></div><p>Se muestra la primera página de resultados, sin afirmar ausencia de asociaciones fuera de ella.</p></section></div>
      <section><h3>3 · Contrastar literatura</h3><label>Consulta de Europe PMC<input id="teLiterature" value="${esc(state.literatureQuery||[c.target?.name,c.disease?.name].filter(Boolean).join(' AND '))}" maxlength="500"></label><div class="te-actions">${button('literature','Buscar publicaciones')}${button('query-counter','Preparar búsqueda de resultados negativos')}</div><p>Hasta 25 referencias por consulta. La búsqueda y el recuento de citas no determinan el sentido de la evidencia.</p><div class="te-papers">${state.papers.map((paper,i)=>`<article><h4>${esc(paper.title)}</h4><p>${esc(paper.year)} · ${esc(paper.authors)}</p><a href="${esc(paper.url)}" target="_blank" rel="noopener">Abrir fuente</a> ${button('add-paper','Añadir al caso',i)}</article>`).join('')}</div></section>
      <section><h3>4 · Libro de evidencia del caso · ${c.evidence.length}</h3><div class="te-papers">${c.evidence.map((paper,i)=>`<article><h4><a href="${esc(paper.url)}" target="_blank" rel="noopener">${esc(paper.title)}</a></h4><p>${esc(paper.year)} · ${esc(paper.retrievedAt)}<br>Consulta: ${esc(paper.query)}</p><label>Interpretación del usuario<select data-paper-field="stance" data-index="${i}">${[['unclear','Pendiente / inconclusa'],['supports','Apoya la hipótesis'],['challenges','Cuestiona la hipótesis']].map(([v,l])=>`<option value="${v}" ${paper.stance===v?'selected':''}>${l}</option>`).join('')}</select></label><label>Resultado relevante, límites y contexto<textarea data-paper-field="note" data-index="${i}" maxlength="2000">${esc(paper.note)}</textarea></label>${button('remove-paper','Quitar del caso',i)}</article>`).join('')||'<p>Añade referencias y documenta su interpretación.</p>'}</div></section>
      <section><h3>5 · Decisión de investigación y entrega</h3><label><input type="checkbox" id="teCounter" ${c.counterSearch?'checked':''}> He revisado la búsqueda de evidencia contraria</label><label>Justificación<textarea data-case-field="rationale" maxlength="2000">${esc(c.rationale)}</textarea></label><label>Decisión<select data-case-field="decision">${[['pending','Pendiente'],['advance','Priorizar investigación'],['hold','Mantener en revisión'],['stop','Pausar esta hipótesis']].map(([v,l])=>`<option value="${v}" ${c.decision===v?'selected':''}>${l}</option>`).join('')}</select></label><p id="teGaps">Pendientes: ${esc(pending.join(' · ')||'campos básicos documentados; requiere revisión científica')}</p><div class="te-actions">${button('map','Registrar caso en Mapa Vivo')}${button('protein','Consultar proteína de la diana')}${state.protein?button('fold','Abrir proteína en Fold Studio'):''}${button('csv','Exportar libro de evidencia CSV')}</div><p>${state.protein?`UniProt vinculado: ${esc(state.protein)}`:''}</p></section>
      <section><h3>Cartera comparada</h3><div class="te-table"><table><thead><tr><th>Caso</th><th>Pareja</th><th>A favor</th><th>En contra</th><th>Sin interpretar</th><th>Pendientes</th><th>Decisión</th></tr></thead><tbody>${state.project.cases.map(item=>`<tr><td>${esc(item.title)}</td><td>${esc(item.target?.name||'—')} / ${esc(item.disease?.name||'—')}</td>${['supports','challenges','unclear'].map(s=>`<td>${item.evidence.filter(e=>e.stance===s).length}</td>`).join('')}<td>${C.gaps(item).length}</td><td>${esc(item.decision)}</td></tr>`).join('')}</tbody></table></div><p>Clasificaciones y decisiones introducidas por el usuario. Los casos se conservan localmente y pueden exportarse como proyecto.</p></section><input id="teFile" type="file" accept=".json" hidden></main>`;
    root().querySelector('main').scrollTop=scroll;
    root().querySelectorAll('input,textarea,select').forEach(el=>el.disabled=state.busy);
  }
  async function click(event) {
    const el=event.target.closest('[data-te]'); if(!el||state.busy)return;
    const action=el.dataset.te; const index=Number(el.dataset.index); const c=current(); state.error='';state.notice='';
    try {
      if(action==='close'){global._synbioAPI.switchToEditorView();return;}
      if(action==='legacy'){global._synbioAPI.openLegacyTranslationalAtlas();return;}
      if(action==='new'){if(state.project.cases.length>=20)throw Error('El proyecto admite 20 casos.');state.project.cases.push(C.fresh());state.active=state.project.cases.length-1;resetSearch();}
      if(action==='search')return run(async()=>{if(!state.query.trim())throw Error('Introduce una entidad.');const data=await graphql('query($q:String!){search(queryString:$q,entityNames:["target","disease"],page:{index:0,size:12}){hits{id name entity}}}',{q:state.query});state.hits=data.search?.hits||[];state.notice=state.hits.length?'Selecciona la entidad exacta.':'Sin resultados.';});
      if(action==='entity'){const hit=state.hits[index];C.changeEntity(c,hit.entity,hit);state.associations=[];state.protein='';state.literatureQuery='';}
      if(action==='associations')return run(async()=>{if(!c.disease)throw Error('Selecciona una enfermedad primero.');const data=await graphql('query($id:String!){disease(efoId:$id){associatedTargets(page:{index:0,size:25}){count rows{score target{id approvedSymbol} datasourceScores{id score}}}}}',{id:c.disease.id});state.associations=data.disease?.associatedTargets?.rows||[];state.associationDate=new Date().toISOString();state.notice=`${state.associations.length} de ${data.disease?.associatedTargets?.count||0} asociaciones. Fuente: Open Targets.`;});
      if(action==='target'){const row=state.associations[index];C.changeEntity(c,'target',{id:row.target.id,name:row.target.approvedSymbol});c.association={targetId:c.target.id,diseaseId:c.disease.id,score:row.score,sources:row.datasourceScores||[],retrievedAt:state.associationDate};state.protein='';state.literatureQuery='';}
      if(action==='query-counter'){state.literatureQuery=`(${[c.target?.name,c.disease?.name].filter(Boolean).join(' AND ')}) AND (negative OR null OR failed OR replication)`;state.notice='Consulta preparada. Ejecútala y revisa la relevancia de los resultados.';}
      if(action==='literature')return run(async()=>{const query=root().querySelector('#teLiterature').value.trim();if(!query)throw Error('Introduce la consulta de literatura.');const url='https://www.ebi.ac.uk/europepmc/webservices/rest/search?format=json&pageSize=25&query='+encodeURIComponent(query);const data=await request(url);state.papers=(data.resultList?.result||[]).map(p=>({key:`${p.source}:${p.id}`,title:p.title,year:p.pubYear,authors:p.authorString||'',url:`https://europepmc.org/article/${encodeURIComponent(p.source)}/${encodeURIComponent(p.id)}`,query,retrievedAt:new Date().toISOString(),stance:'unclear',note:''}));state.notice=`${data.hitCount||0} resultados; mostrando ${state.papers.length}. Fuente: Europe PMC.`;});
      if(action==='add-paper'){const paper=state.papers[index];if(c.evidence.some(p=>p.key===paper.key))throw Error('Esta referencia ya está en el caso.');if(c.evidence.length>=100)throw Error('Límite de 100 referencias por caso.');c.evidence.push({...paper});}
      if(action==='remove-paper')c.evidence.splice(index,1);
      if(action==='map'){global.ProgramMapWorkbench.recordComputation({kind:'evidence',title:`Atlas · ${c.title}`,detail:`${c.hypothesis}\nDecisión de investigación: ${c.decision}. ${c.rationale}`,payload:{case:JSON.parse(JSON.stringify(c)),gaps:C.gaps(c)}});state.notice='Caso registrado con fuentes y justificación en Mapa Vivo.';}
      if(action==='protein')return run(async()=>{if(!c.target)throw Error('Selecciona una diana.');const data=await graphql('query($id:String!){target(ensemblId:$id){proteinIds{id source}}}',{id:c.target.id});state.protein=data.target?.proteinIds?.find(p=>/uniprot/i.test(p.source))?.id||'';state.notice=state.protein?'Proteína vinculada por Open Targets.':'El proveedor no devolvió un identificador UniProt.';});
      if(action==='fold'){global._synbioAPI.openSidebarPanel('fold-studio');global.FoldStudioWorkbench.predict(state.protein);return;}
      if(action==='export')download('atlas-evidence.json',JSON.stringify(C.validate(state.project),null,2),'application/json');
      if(action==='csv'){const quote=v=>{const text=String(v??'');const safe=/^\s*[=+@-]/.test(text)?"'"+text:text;return `"${safe.replace(/"/g,'""')}"`;};download('atlas-evidence.csv',[['title','year','url','query','retrieved_at','user_stance','user_note'],...c.evidence.map(p=>[p.title,p.year,p.url,p.query,p.retrievedAt,p.stance,p.note])].map(row=>row.map(quote).join(',')).join('\n'),'text/csv');}
      if(action==='import'){root().querySelector('#teFile').click();return;}
      persist();render();
    }catch(error){state.error=error.message;render();}
  }
  function resetSearch(){state.hits=[];state.papers=[];state.associations=[];state.protein='';state.literatureQuery='';}
  function download(name,text,type){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function open(options = {}) {
    if (options.query) state.query = String(options.query).slice(0, 300);
    global._synbioAPI?.switchToEditorView();
    const panel=document.getElementById('toolPanelContainer');panel.dataset.translationalWorkbench='1';panel.dataset.workspacePerspective='translational-atlas';panel.classList.add('te-host');panel.style.display='flex';
    for(const id of ['welcomeScreen','editorContainer','circuitCanvasContainer']){const el=document.getElementById(id);if(el)el.style.display='none';}
    panel.innerHTML='<div id="teRoot"></div>';
    root().addEventListener('click',click);
    root().addEventListener('input',event=>{const el=event.target;if(el.id==='teQuery')state.query=el.value;if(el.id==='teLiterature')state.literatureQuery=el.value;if(el.dataset.caseField){current()[el.dataset.caseField]=el.value;persist();}if(el.dataset.paperField){current().evidence[Number(el.dataset.index)][el.dataset.paperField]=el.value;persist();}});
    root().addEventListener('change',async event=>{const el=event.target;if(el.id==='teCase'){state.active=Number(el.value);resetSearch();render();}if(el.id==='teCounter'){current().counterSearch=el.checked;persist();render();}if(el.dataset.caseField||el.dataset.paperField){if(el.dataset.caseField)current()[el.dataset.caseField]=el.value;else current().evidence[Number(el.dataset.index)][el.dataset.paperField]=el.value;persist();render();}if(el.id==='teFile'){const file=el.files[0];if(!file)return;try{if(file.size>3000000)throw Error('Proyecto de hasta 3 MB.');const project=C.validate(JSON.parse(await file.text()));state.project=project;state.active=0;resetSearch();persist();}catch(error){state.error=error.message;}render();}});
    render();
  }
  global.TranslationalEvidenceStudio={open};
})(window);
