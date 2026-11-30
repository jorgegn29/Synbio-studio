(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./systems-foundry-core'):root.SystemsFoundryCore);if(typeof module==='object'&&module.exports)module.exports=api;else root.SystemsFoundryRuntime=api;})(globalThis,function(F){
  'use strict';
  const abortError=()=>Object.assign(Error('Ejecución cancelada; los artefactos terminados se conservan.'),{name:'AbortError'});
  class Cache{
    constructor(maxBytes=16*1024*1024){this.maxBytes=maxBytes;this.entries=new Map();this.size=0;}
    get(key){const e=this.entries.get(key);if(!e)return null;this.entries.delete(key);this.entries.set(key,e);return F.clone(e.output);}
    set(key,output){const size=F.bytes(output);if(size>this.maxBytes)return;const previous=this.entries.get(key);if(previous){this.size-=previous.size;this.entries.delete(key);}while(this.size+size>this.maxBytes&&this.entries.size){const [id,e]=this.entries.entries().next().value;this.entries.delete(id);this.size-=e.size;}this.entries.set(key,{output:F.clone(output),size});this.size+=size;}
    clear(){this.entries.clear();this.size=0;}
    async checkpoint(limit=3e6){const rows=[];let size=0;for(const [key,e]of Array.from(this.entries).reverse()){if(size+e.size>limit)continue;rows.push({key,output:e.output,checksum:await F.digest({engine:F.ENGINE,key,output:e.output})});size+=e.size;}return{engine:F.ENGINE,entries:rows};}
    async restore(snapshot){if(snapshot?.engine!==F.ENGINE||!Array.isArray(snapshot.entries)||snapshot.entries.length>2048)return 0;let count=0;for(const e of snapshot.entries){if(!/^[a-f0-9]{64}$/.test(e.key)||F.bytes(e.output)>this.maxBytes)continue;if(e.checksum===await F.digest({engine:F.ENGINE,key:e.key,output:e.output})){this.set(e.key,e.output);count++;}}return count;}
  }
  function workerExecutor(){
    const slots=[];
    const execute=(node,inputs,signal)=>new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(abortError());return;}
      let slot=slots.find(s=>!s.busy);if(!slot){slot={worker:new Worker('panels/systems-foundry-worker.js'),busy:false};slots.push(slot);}slot.busy=true;
      const cleanup=()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);slot.busy=false;slot.worker.onmessage=null;slot.worker.onerror=null;};
      const terminate=error=>{cleanup();slot.worker.terminate();slots.splice(slots.indexOf(slot),1);reject(error);};
      const cancel=()=>terminate(abortError()),timer=setTimeout(()=>terminate(Error('Límite de 30 segundos por tarea alcanzado.')),30000);
      signal?.addEventListener('abort',cancel,{once:true});
      slot.worker.onmessage=e=>{cleanup();e.data.error?reject(Error(e.data.error)):resolve(e.data.output);};slot.worker.onerror=e=>terminate(Error(e.message||'Worker no disponible.'));
      try{slot.worker.postMessage({node,inputs});}catch(e){terminate(e);}
    });
    execute.dispose=()=>{for(const slot of slots)slot.worker.terminate();slots.length=0;};return execute;
  }
  async function execute(program,options={}) {
    const {cache=new Cache(),concurrency=2,budgetBytes=16*1024*1024,
      executor=async(n,i)=>{await new Promise(r=>setTimeout(r,0));return F.evaluate(n,i);},
      signal,onEvent=()=>{},retries=0,faults={}}=options;
    const ir=F.compile(program);
    if(!ir.ok)throw Error(ir.diagnostics.filter(d=>d.severity==='error').map(d=>`${d.node}: ${d.message}`).join('\n'));
    if(!Number.isInteger(concurrency)||concurrency<1||concurrency>4||!Number.isFinite(budgetBytes)||budgetBytes<1024||budgetBytes>64*1024*1024)throw Error('Concurrencia 1–4 y presupuesto de payload hasta 64 MiB.');
    if(!Number.isInteger(retries)||retries<0||retries>2)throw Error('Reintentos: entero de 0 a 2.');
    for(const [id,n]of Object.entries(faults))if(!ir.order.includes(id)||!Number.isInteger(n)||n<1||n>3)throw Error('Fallo inyectado: nodo válido y de 1 a 3 intentos fallidos.');
    const start=Date.now(),run={format:'systems-foundry-run',version:1,id:'sf-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),at:new Date().toISOString(),engine:F.ENGINE,program:F.clone(program),programHash:await F.digest(program),status:'running',artifacts:{},tasks:{},events:[],requirements:[],policy:{concurrency,budgetBytes,retries,faults:F.clone(faults)},stats:{computed:0,reused:0,coalesced:0,attempts:0,retries:0,injected:0,failed:0,blocked:0,peakWorkers:0,peakPayloadBytes:0,elapsedMs:0}};
    let seq=0;
    const emit=(type,detail={})=>{const e={seq:seq++,type,ms:Date.now()-start,...detail};run.events.push(e);onEvent(e,run);return e;};
    const pending=new Set(ir.order),active=new Map(),flights=new Map(),lanes=new Set();let activeBytes=0;
    async function compute(id,node,payload,lane){
      for(let attempt=1;attempt<=retries+1;attempt++){
        if(signal?.aborted)throw abortError();
        run.stats.attempts++;emit('attempt',{node:id,lane,attempt});
        try{
          if(attempt<=(faults[id]||0)){run.stats.injected++;emit('fault-injected',{node:id,lane,attempt});throw Error('Fallo transitorio inyectado antes del cálculo.');}
          return await executor(node,F.clone(payload),signal);
        }catch(e){
          if(e.name==='AbortError'||signal?.aborted)throw abortError();
          if(attempt>retries)throw e;
          run.stats.retries++;emit('retry',{node:id,lane,attempt,message:e.message});
        }
      }
    }
    async function task(id,payload,charge,lane){
      const node=ir.nodes.find(n=>n.id===id),t0=Date.now();let key,startedMs=null,origin='computed';
      try{
        key=await F.digest({engine:F.ENGINE,op:node.op,params:node.params||{},inputs:payload});
        if(signal?.aborted)throw abortError();
        // Fault targets deliberately bypass cache/coalescing so the declared failure is exercised.
        const hit=faults[id]?null:cache.get(key);let output;
        if(hit){output=hit;origin='reused';run.stats.reused++;emit('cache-hit',{node:id,key,lane});}
        else if(!faults[id]&&flights.has(key)){
          origin='coalesced';run.stats.coalesced++;emit('coalesced',{node:id,key,lane});output=F.clone(await flights.get(key));
        }else{
          startedMs=emit('started',{node:id,key,lane}).ms;
          const calculation=(async()=>{const out=await compute(id,node,payload,lane);if(signal?.aborted)throw abortError();if(F.bytes(out)>budgetBytes)throw Error('Salida superior al presupuesto de payload.');return out;})();
          // Attach a handler immediately: another task may join after the calculation rejects.
          calculation.catch(()=>{});if(!faults[id])flights.set(key,calculation);
          try{output=await calculation;cache.set(key,output);run.stats.computed++;}finally{if(!faults[id])flights.delete(key);}
        }
        if(signal?.aborted)throw abortError();
        const finishedMs=Date.now()-start;
        run.artifacts[id]=output;run.tasks[id]={status:origin==='reused'?'reused':'completed',origin,key,lane,startedMs,finishedMs,ms:Date.now()-t0,bytes:F.bytes(output)};
        emit('completed',{node:id,key,lane,origin,reused:origin==='reused'});
      }catch(e){
        run.tasks[id]={status:e.name==='AbortError'?'cancelled':'failed',error:e.message,key,lane,startedMs,finishedMs:Date.now()-start,ms:Date.now()-t0};
        if(e.name!=='AbortError')run.stats.failed++;
        emit(run.tasks[id].status,{node:id,lane,message:e.message});
      }finally{activeBytes-=charge;lanes.delete(lane);active.delete(id);}
    }
    emit('run-start',{concurrency,budgetBytes,retries});
    while(pending.size||active.size){
      if(signal?.aborted){await Promise.all(active.values());for(const id of pending)run.tasks[id]={status:'cancelled'};pending.clear();break;}
      let dispatched=false;
      for(const id of [...pending]){
        const parents=ir.deps[id];
        if(parents.some(p=>['failed','blocked','cancelled'].includes(run.tasks[p]?.status))){pending.delete(id);run.tasks[id]={status:'blocked',error:'Una dependencia no produjo artefactos.'};run.stats.blocked++;emit('blocked',{node:id});dispatched=true;continue;}
        if(!parents.every(p=>Object.hasOwn(run.artifacts,p))||active.size>=concurrency)continue;
        const node=ir.nodes.find(n=>n.id===id),inputs=Object.fromEntries(Object.entries(node.inputs||{}).map(([name,r])=>[name,run.artifacts[r.node][r.port]])),charge=F.bytes({node,inputs});
        if(charge>budgetBytes){pending.delete(id);run.tasks[id]={status:'failed',error:'Entrada superior al presupuesto de payload.'};run.stats.failed++;emit('failed',{node:id,message:run.tasks[id].error});dispatched=true;continue;}
        if(activeBytes+charge>budgetBytes)continue;
        const lane=Array.from({length:concurrency},(_,i)=>i).find(i=>!lanes.has(i));lanes.add(lane);
        pending.delete(id);activeBytes+=charge;emit('scheduled',{node:id,lane});
        const promise=task(id,inputs,charge,lane);active.set(id,promise);
        run.stats.peakWorkers=Math.max(run.stats.peakWorkers,active.size);run.stats.peakPayloadBytes=Math.max(run.stats.peakPayloadBytes,activeBytes);dispatched=true;
      }
      if(active.size)await Promise.race(active.values());else if(pending.size&&!dispatched)throw Error('El planificador no pudo avanzar.');
    }
    run.requirements=F.requirements(program,run.artifacts);
    run.status=signal?.aborted?'cancelled':run.stats.failed?'failed':run.requirements.some(r=>r.status!=='pass')?'requirements-failed':'completed';
    run.stats.elapsedMs=Date.now()-start;emit('run-end',{status:run.status});return run;
  }
  async function explore(program,axes,options={}){
    const grid=F.space(program,axes),baseline=Object.fromEntries(grid.axes.map(a=>[a.node,program.nodes.find(n=>n.id===a.node).params.value])),rows=[];let witness=null;const started=Date.now();
    for(let i=0;i<grid.total;i++){if(options.signal?.aborted)break;const values=grid.combinations[i],run=await execute(F.apply(program,values),options),row={index:i,values,runId:run.id,programHash:run.programHash,status:run.status,requirements:run.requirements,stats:run.stats};rows.push(row);options.onSample?.(row,i+1,grid.total);if(!witness&&run.status==='requirements-failed')witness={values:F.clone(values),requirements:run.requirements,programHash:run.programHash};}
    // Greedy 1-minimal witness under reverting one changed parameter to baseline; not a global minimum.
    let reductionChecks=0;if(witness&&!options.signal?.aborted){let changed=true;while(changed&&!options.signal?.aborted){changed=false;for(const id of Object.keys(witness.values)){if(witness.values[id]===baseline[id]||options.signal?.aborted)continue;const candidate={...witness.values,[id]:baseline[id]},r=await execute(F.apply(program,candidate),options);reductionChecks++;if(r.status==='requirements-failed'){witness={values:candidate,requirements:r.requirements,programHash:r.programHash};changed=true;}}}}
    const accepted=rows.filter(r=>r.status==='completed'),rejected=rows.filter(r=>r.status==='requirements-failed'),errors=rows.filter(r=>r.status==='failed');
    return{format:'systems-foundry-search',version:1,engine:F.ENGINE,programHash:await F.digest(program),program:F.clone(program),axes:grid.axes,total:grid.total,evaluated:rows.length,cancelled:!!options.signal?.aborted,rows,accepted:accepted.length,rejected:rejected.length,errors:errors.length,witness:options.signal?.aborted?null:witness,reductionChecks,elapsedMs:Date.now()-started,scope:'Malla discreta; sin garantía fuera de las muestras. Contraejemplo 1-mínimo por reversión individual al valor base.'};
  }
  return{Cache,execute,explore,workerExecutor};
});
