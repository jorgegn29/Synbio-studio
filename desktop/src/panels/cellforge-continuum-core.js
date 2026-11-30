(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./cellforge-core'):root.CellForgeCore);if(typeof module==='object'&&module.exports)module.exports=api;else root.CellForgeContinuumCore=api;})(globalThis,function(C){
  'use strict';
  function signature(model){return C.fingerprint({id:model.id,metabolites:model.metabolites.map(m=>m.id),reactions:model.reactions.map(r=>[r.id,r.metabolites,r.enzyme]),units:model.reactionUnits});}
  function axes(model){const list=[];
    for(const e of model.enzymes)list.push({key:'enzyme:'+e.id,kind:'enzyme',target:e.id,label:'Actividad · '+e.name,min:0,max:2,unit:'×'});
    if(model.enzymes.length)list.push({key:'pool',kind:'pool',label:'Pool proteico',min:.001,max:.025,unit:'g/gDW'});
    if(model.maintenance)list.push({key:'atp',kind:'atp',label:'Demanda ATP adicional',min:0,max:model.enzymes.length?8:40,unit:'mmol/gDW/h'});
    for(const r of model.reactions){const inverse=r.lower<0;list.push({key:'bound:'+r.id,kind:'bound',target:r.id,inverse,label:(inverse?'Capacidad inversa · ':'Capacidad directa · ')+r.id,min:0,max:Math.min(1000,Math.max(2,(inverse?-r.lower:r.upper)*2)),unit:C.fluxUnit(model,r.id)});}
    return list;
  }
  function defaults(model){const all=axes(model);const x=model.enzymes.length?all.find(a=>a.target==='E_SYN')||all[0]:all.find(a=>/EX_glc|CARBON/.test(a.target||''))||all[0];const y=all.find(a=>a.key===(model.enzymes.length?'pool':'atp'))||all.find(a=>a.key!==x.key)||x;const w=all.find(a=>a.key!==x.key&&a.key!==y.key&&(/EX_o2/.test(a.target||'')||a.key==='atp'))||all.find(a=>a.key!==x.key&&a.key!==y.key);return{x:C.clone(x),y:C.clone(y),w:w?{...C.clone(w),max:/EX_o2/.test(w.target||'')?40:w.max}:null,resolution:8,layers:w?4:1};}
  function validateAxes(model,input){const catalog=axes(model),parse=a=>{const known=catalog.find(x=>x.key===a?.key);if(!known)throw Error('Dimensión de exploración desconocida.');if(a.min===null||a.max===null||String(a.min).trim()===''||String(a.max).trim()==='')throw Error('Completa los límites de cada dimensión.');const min=Number(a.min),max=Number(a.max);const ceiling=known.kind==='pool'?5:known.kind==='enzyme'?100:1000;if(!Number.isFinite(min)||!Number.isFinite(max)||min<0||max<=min||max>ceiling)throw Error('Rango de dimensión inválido.');return{...known,min,max};};
    const x=parse(input.x),y=parse(input.y),w=input.w?parse(input.w):null,layers=w?Number(input.layers??4):1,resolution=Number(input.resolution??8);if(new Set([x.key,y.key,...(w?[w.key]:[])]).size!==(w?3:2))throw Error('Elige dimensiones distintas.');if(!Number.isInteger(layers)||layers<1||layers>6||(w&&layers<2))throw Error('Se admiten de 2 a 6 capas para la dimensión adicional.');if(!Number.isInteger(resolution)||resolution<3||resolution>12)throw Error('La malla admite de 3 a 12 muestras por eje.');return{x,y,w,layers,resolution};}
  function applyAxis(model,config,axis,value){const c=C.clone(config);
    if(axis.kind==='enzyme')c.activities={...c.activities,[axis.target]:value};
    if(axis.kind==='pool')c.pool=value;
    if(axis.kind==='atp')c.atpDemand=value;
    if(axis.kind==='bound'){const r=model.reactions.find(r=>r.id===axis.target);const b={...(c.bounds[r.id]||{lower:r.lower,upper:r.upper})};if(axis.inverse)b.lower=-value;else b.upper=value;c.bounds={...c.bounds,[r.id]:b};}
    return c;
  }
  function sampleConfig(model,config,scan,i,j,layer=0){const n=scan.resolution;if(![i,j,layer].every(Number.isInteger)||i<0||i>=n||j<0||j>=n||layer<0||layer>=scan.layers)throw Error('Índice de muestra fuera de la malla.');const x=scan.x.min+(scan.x.max-scan.x.min)*i/(n-1),y=scan.y.min+(scan.y.max-scan.y.min)*j/(n-1),w=scan.w?scan.w.min+(scan.w.max-scan.w.min)*layer/(scan.layers-1):null;let c=applyAxis(model,applyAxis(model,config,scan.x,x),scan.y,y);if(scan.w)c=applyAxis(model,c,scan.w,w);return{config:c,x,y,w};}
  function scan(raw,input,data,spec,progress=()=>{}){const started=Date.now(),model=C.normalize(raw),config=C.validateConfig(model,input),observations=C.observations(model,data),parameters=validateAxes(model,spec),cells=[],n=parameters.resolution,layers=parameters.layers;
    for(let layer=0;layer<layers;layer++)for(let j=0;j<n;j++){progress(`Exploración ${layer*n+j+1}/${layers*n} · ${n*n*layers} estados independientes`);for(let i=0;i<n;i++){const point=sampleConfig(model,config,parameters,i,j,layer);let result;try{const conflict=Object.values(point.config.bounds||{}).some(b=>b.lower>b.upper);result=conflict?{status:'infeasible',reason:'El límite explorado cruza un mínimo o máximo conservado del escenario.'}:C.solve(model,point.config,observations);}catch(error){result={status:'error',reason:error.message};}cells.push({i,j,layer,x:point.x,y:point.y,w:point.w,result});}}
    const feasible=cells.filter(c=>c.result.status==='optimal'),best=feasible.reduce((a,b)=>!a||b.result.objective>a.result.objective?b:a,null);
    return{version:1,engine:C.VERSION,signature:signature(model),parameters,cells,feasible:feasible.length,total:cells.length,best:best?{i:best.i,j:best.j,layer:best.layer,value:best.result.objective}:null,elapsedMs:Date.now()-started,unit:C.fluxUnit(model,config.objective),inputFingerprint:C.fingerprint({model,config,data:observations,parameters}),notes:['Cada punto resuelve de nuevo el problema estacionario. La dimensión adicional es un tercer parámetro, no tiempo biológico.','El paisaje muestra cortes de datos de cuatro dimensiones: dos parámetros, altura objetivo y un tercer parámetro que selecciona la capa.','La superficie entre muestras es una ayuda visual; solo sus puntos discretos tienen soluciones verificadas.','La velocidad de los trazadores representa flujo normalizado; no describe difusión ni trayectorias moleculares.']};
  }
  function graph(model){const nodes=[],edges=[],index=new Map(),routes=[...new Set(model.reactions.map(r=>r.subsystem))];
    const add=n=>{index.set(n.id,nodes.length);nodes.push(n);};
    model.metabolites.forEach((m,i)=>{const t=i*2.399963;const radius=3+5*Math.sqrt((i+.5)/model.metabolites.length);add({id:'m:'+m.id,key:m.id,kind:'metabolite',label:m.name,compartment:m.compartment,position:[Math.cos(t)*radius*1.8,Math.sin(t)*radius,Math.sin(t*.47)*5]});});
    model.reactions.forEach((r,i)=>{const group=routes.indexOf(r.subsystem),t=(group+.5)/Math.max(1,routes.length)*Math.PI*2;add({id:'r:'+r.id,key:r.id,kind:'reaction',label:r.name,route:r.subsystem,position:[Math.cos(t)*9+Math.sin(i*2.4)*2,Math.sin(t)*5,Math.cos(i*1.3)*5]});for(const [id,s]of Object.entries(r.metabolites))if(s!==0)edges.push({id:r.id+'/'+id,from:s<0?'m:'+id:'r:'+r.id,to:s<0?'r:'+r.id:'m:'+id,reaction:r.id,coefficient:Math.abs(s),kind:'flux'});});
    // Reproducible topology layout, never interpreted as measured cellular coordinates.
    for(let step=0;step<65;step++){const force=nodes.map(()=>[0,0,0]);
      for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){const a=nodes[i].position,b=nodes[j].position,dx=a[0]-b[0],dy=a[1]-b[1],dz=a[2]-b[2],d2=dx*dx+dy*dy+dz*dz+.3,k=.14/(d2*Math.sqrt(d2));for(let k2=0;k2<3;k2++){const v=(a[k2]-b[k2])*k;force[i][k2]+=v;force[j][k2]-=v;}}
      for(const edge of edges){const a=index.get(edge.from),b=index.get(edge.to),pa=nodes[a].position,pb=nodes[b].position;for(let k=0;k<3;k++){const f=(pb[k]-pa[k])*.008;force[a][k]+=f;force[b][k]-=f;}}
      nodes.forEach((node,i)=>node.position=node.position.map((v,k)=>Math.max(k===0?-17:-8,Math.min(k===0?17:8,v+force[i][k]-.002*v))));
    }
    model.enzymes.forEach((e,i)=>{const rx=model.reactions.filter(r=>r.enzyme===e.id),positions=rx.map(r=>nodes[index.get('r:'+r.id)].position);const center=positions.length?[0,1,2].map(k=>positions.reduce((s,p)=>s+p[k],0)/positions.length):[0,0,0];add({id:'e:'+e.id,key:e.id,kind:'enzyme',label:e.name,position:[center[0],center[1]+2,center[2]+2+(i%3)]});for(const r of rx)edges.push({id:'enzyme/'+e.id+'/'+r.id,from:'e:'+e.id,to:'r:'+r.id,reaction:r.id,kind:'catalysis'});});
    return{signature:signature(model),nodes,edges,routes};
  }
  function frame(model,graph,result,baseline=null){const optimal=result?.status==='optimal',flux=result?.fluxes||{},previous=baseline?.status==='optimal'?baseline.fluxes:{};const max=Math.max(1e-9,...Object.values(flux).map(Math.abs));
    const reactions=new Map(model.reactions.map(r=>[r.id,r]));
    const nodeValues=graph.nodes.map(node=>{const related=node.kind==='reaction'?[reactions.get(node.key)]:node.kind==='enzyme'?model.reactions.filter(r=>r.enzyme===node.key):model.reactions.filter(r=>r.metabolites[node.key]);const flow=related.reduce((s,r)=>s+Math.abs(flux[r.id]||0)*(node.kind==='metabolite'?Math.abs(r.metabolites[node.key]||0):1),0);return{...node,flow,delta:related.reduce((s,r)=>s+(flux[r.id]||0)-(previous?.[r.id]||0),0),usage:node.kind==='enzyme'?result?.enzymeUsage?.find(e=>e.id===node.key)?.fraction??null:null};});
    if(!optimal||!baseline||baseline.status!=='optimal')nodeValues.forEach(n=>n.delta=null);
    return{optimal,max,nodes:nodeValues,edges:graph.edges.map(edge=>{const value=flux[edge.reaction]||0;return{...edge,value,delta:optimal&&baseline?.status==='optimal'?value-(previous?.[edge.reaction]||0):null,strength:Math.log1p(Math.abs(value))/Math.log1p(max),active:optimal&&Math.abs(value)>1e-8,reverse:value<0};})};
  }
  function compatibleLandscape(saved,current,parameters){
    const stable=v=>JSON.stringify(v,(_k,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
    if(stable(saved.model)!==stable(current.model)||stable(saved.data||[])!==stable(current.data||[]))return false;
    const strip=input=>{let c=C.clone(input);for(const a of [parameters.x,parameters.y,parameters.w].filter(Boolean))c=applyAxis(current.model,c,a,a.min);return c;};
    return stable(strip(saved.config))===stable(strip(current.config));
  }
  return{signature,axes,defaults,validateAxes,applyAxis,sampleConfig,scan,graph,frame,compatibleLandscape};
});
