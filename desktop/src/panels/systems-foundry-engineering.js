(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./systems-foundry-core'):root.SystemsFoundryCore,node?require('./systems-foundry-runtime'):root.SystemsFoundryRuntime);
  if(node)module.exports=api;else root.SystemsFoundryEngineering=api;
})(globalThis,function(F,R){
  'use strict';
  function impact(before,after){
    const ir=F.compile(after);if(!ir.ok)throw Error('Compila el programa antes de analizar el impacto.');
    if(!before)return{changed:ir.order,dirty:ir.order,clean:[],removed:[],contractsChanged:true};
    const old=new Map(before.nodes.map(n=>[n.id,n]));
    const changed=after.nodes.filter(n=>F.stable(n)!==F.stable(old.get(n.id)||null)).map(n=>n.id),dirty=new Set(changed.flatMap(id=>F.affected(ir,id)));
    return{changed,dirty:[...dirty],clean:ir.order.filter(id=>!dirty.has(id)),removed:before.nodes.filter(n=>!ir.order.includes(n.id)).map(n=>n.id),contractsChanged:F.stable(before.requirements)!==F.stable(after.requirements)};
  }
  function frame(run,seq){
    const statuses=Object.fromEntries(run.program.nodes.map(n=>[n.id,'pending'])),visible=[],events=run.events.filter(e=>e.seq<=seq);
    for(const e of events){if(!e.node)continue;if(e.type==='scheduled')statuses[e.node]='queued';if(e.type==='started'||e.type==='attempt')statuses[e.node]='running';if(e.type==='retry')statuses[e.node]='retrying';if(e.type==='fault-injected')statuses[e.node]='injected';if(e.type==='cache-hit')statuses[e.node]='reused';if(e.type==='coalesced')statuses[e.node]='coalesced';if(e.type==='completed'){statuses[e.node]=e.reused?'reused':'completed';visible.push(e.node);}if(['failed','blocked','cancelled'].includes(e.type))statuses[e.node]=e.type;}
    const last=events.at(-1);if(last?.type==='run-end'&&last.status==='cancelled')for(const id of Object.keys(statuses))if(['pending','queued','running'].includes(statuses[id]))statuses[id]='cancelled';
    return{seq:last?.seq??-1,ms:last?.ms??0,event:last||null,statuses,visible:[...new Set(visible)],complete:events.length===run.events.length};
  }
  function profile(run){
    const ir=F.compile(run.program),distance={},paths={},intervals=[];
    for(const id of ir.order){const t=run.tasks[id],duration=Number.isFinite(t?.startedMs)&&Number.isFinite(t?.finishedMs)?Math.max(0,t.finishedMs-t.startedMs):0;
      let parent=null;for(const p of ir.deps[id])if(parent===null||(distance[p]||0)>(distance[parent]||0))parent=p;
      distance[id]=(parent?distance[parent]||0:0)+duration;paths[id]=[...(parent?paths[parent]||[]:[]),id];
      if(duration||t?.origin==='computed')intervals.push({node:id,lane:t.lane||0,start:t.startedMs||0,end:t.finishedMs||0,duration,status:t.status});
    }
    const last=ir.order.reduce((best,id)=>distance[id]>(distance[best]||0)?id:best,ir.order[0]);
    const operationTotals={};for(const n of run.program.nodes){const interval=intervals.find(t=>t.node===n.id);if(interval)operationTotals[n.op]=(operationTotals[n.op]||0)+interval.duration;}
    return{criticalPath:paths[last]||[],criticalMs:distance[last]||0,wallMs:run.stats.elapsedMs,taskWallMs:intervals.reduce((sum,x)=>sum+x.duration,0),intervals,operationTotals,scope:'Tiempos de pared de tareas, incluyen workers/IPC y reintentos; no tiempo CPU ni aceleración respecto a ejecución secuencial.'};
  }
  async function benchmark(program,options={}){
    const cache=new R.Cache(options.budgetBytes),runs=[],started=Date.now();
    const perform=async(label,p)=>{options.onStage?.(label);const r=await R.execute(p,{...options,cache});runs.push(r);return r;};
    const cold=await perform('1/3 · ejecución fría',program);if(options.signal?.aborted)return{format:'systems-foundry-benchmark',version:1,engine:F.ENGINE,programHash:cold.programHash,cancelled:true,runs};
    const warm=await perform('2/3 · reutilización',program);if(options.signal?.aborted)return{format:'systems-foundry-benchmark',version:1,engine:F.ENGINE,programHash:cold.programHash,cancelled:true,runs};
    const scalar=program.nodes.find(n=>n.op==='scalar');if(!scalar)throw Error('El benchmark incremental necesita al menos un escalar.');
    const changed=F.apply(program,{[scalar.id]:scalar.params.value===0?.1:scalar.params.value*1.05}),incremental=await perform('3/3 · cambio selectivo',changed);
    return{format:'systems-foundry-benchmark',version:1,programHash:cold.programHash,engine:F.ENGINE,runs,cancelled:!!options.signal?.aborted,mutation:{node:scalar.id,before:scalar.params.value,after:changed.nodes.find(n=>n.id===scalar.id).params.value},impact:impact(program,changed),identicalWarmOutputs:F.stable(cold.artifacts)===F.stable(warm.artifacts),elapsedMs:Date.now()-started,summary:[cold,warm,incremental].map((r,i)=>({label:['Fría','Reutilizada','Cambio selectivo'][i],ms:r.stats.elapsedMs,computed:r.stats.computed,reused:r.stats.reused,coalesced:r.stats.coalesced||0,failed:r.stats.failed}))};
  }
  async function resilience(program,{target,failures=1,retries=1,...options}={}){
    if(!program.nodes.some(n=>n.id===target))throw Error('Selecciona un nodo para el fallo controlado.');
    if(!Number.isInteger(failures)||failures<1||failures>3||!Number.isInteger(retries)||retries<0||retries>2)throw Error('Inyección 1–3 fallos, política 0–2 reintentos.');
    options.onStage?.('1/2 · referencia sin fallos');
    const baseline=await R.execute(program,{...options,cache:new R.Cache(options.budgetBytes)});
    if(options.signal?.aborted)return{format:'systems-foundry-resilience',version:1,engine:F.ENGINE,programHash:baseline.programHash,target,failures,retries,cancelled:true,runs:[baseline]};
    options.onStage?.('2/2 · fallo inyectado y recuperación');
    const probe=await R.execute(program,{...options,cache:new R.Cache(options.budgetBytes),retries,faults:{[target]:failures}}),ir=F.compile(program);
    const affected=F.affected(ir,target),blocked=Object.entries(probe.tasks).filter(([,t])=>t.status==='blocked').map(([id])=>id),sameOutputs=F.stable(baseline.artifacts)===F.stable(probe.artifacts);
    return{format:'systems-foundry-resilience',version:1,engine:F.ENGINE,programHash:baseline.programHash,target,failures,retries,cancelled:!!options.signal?.aborted,runs:[baseline,probe],affected,blocked,independent:ir.order.filter(id=>!affected.includes(id)),sameOutputs,recovered:!options.signal?.aborted&&probe.stats.injected>0&&probe.stats.failed===0&&sameOutputs,differences:F.compare(baseline,probe),scope:'Fallos sintéticos antes del cálculo, con cachés frías independientes. No simula todos los fallos del sistema operativo, hardware o red.'};
  }
  return{impact,frame,profile,benchmark,resilience};
});
