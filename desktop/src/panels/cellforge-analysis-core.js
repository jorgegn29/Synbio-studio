(function(root,factory){const C=typeof module==='object'&&module.exports?require('./cellforge-core'):root.CellForgeCore;const api=factory(C);if(typeof module==='object'&&module.exports)module.exports=api;else root.CellForgeAnalysisCore=api;})(globalThis,function(C){
  'use strict';
  function prepare(atlas){
    const n=atlas?.parameters?.resolution,layers=atlas?.parameters?.layers;
    if(!Number.isInteger(n)||n<3||n>12||!Number.isInteger(layers)||layers<1||layers>6||!Array.isArray(atlas.cells)||atlas.cells.length!==n*n*layers)throw Error('Malla de exploración incompleta o no reconocida.');
    for(let index=0;index<atlas.cells.length;index++){
      const p=atlas.cells[index];
      if(!p||p.i!==index%n||p.j!==Math.floor(index/n)%n||p.layer!==Math.floor(index/(n*n))||!['optimal','infeasible','error','unbounded'].includes(p.result?.status))throw Error('Índices o estados de la malla inválidos.');
      if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||(atlas.parameters.w&&!Number.isFinite(p.w)))throw Error('Coordenadas paramétricas inválidas.');
      if(p.result.status==='optimal'&&(!Number.isFinite(p.result.objective)||!p.result.fluxes||Array.isArray(p.result.fluxes)||typeof p.result.fluxes!=='object'||Object.values(p.result.fluxes).some(v=>!Number.isFinite(v))))throw Error('Resultado numérico inválido.');
    }
    return {n,layers,count:atlas.cells.length};
  }
  function neighbors(index,n,layers){
    const i=index%n,j=Math.floor(index/n)%n,k=Math.floor(index/(n*n)),out=[];
    if(i>0)out.push(index-1);if(i<n-1)out.push(index+1);if(j>0)out.push(index-n);if(j<n-1)out.push(index+n);if(k>0)out.push(index-n*n);if(k<layers-1)out.push(index+n*n);return out;
  }
  const admitted=(p,target)=>p.result.status==='optimal'&&p.result.objective>=target-1e-8*Math.max(1,Math.abs(target));
  function targetNumber(value){if(value===null||value===undefined||String(value).trim()===''||!Number.isFinite(Number(value)))throw Error('Introduce un umbral numérico.');return Number(value);}
  function analyze(atlas,inputTarget,directions={x:'min',y:'min',w:'min'}){
    const {n,layers,count}=prepare(atlas),target=targetNumber(inputTarget),cells=atlas.cells,values=cells.filter(p=>p.result.status==='optimal').map(p=>p.result.objective);
    const allowed=cells.map(p=>admitted(p,target)),margin=Array(count).fill(null),queue=[];
    for(let i=0;i<count;i++)if(!allowed[i]){margin[i]=0;queue.push(i);}
    for(let head=0;head<queue.length;head++){const i=queue[head];for(const j of neighbors(i,n,layers))if(margin[j]===null){margin[j]=margin[i]+1;queue.push(j);}}
    const boundaries=[],boundaryNodes=new Set();let jump=null;
    for(let i=0;i<count;i++)for(const j of neighbors(i,n,layers))if(j>i){
      const a=cells[i],b=cells[j],both=a.result.status==='optimal'&&b.result.status==='optimal';
      let kind=null;
      if((a.result.status==='optimal'&&b.result.status==='infeasible')||(b.result.status==='optimal'&&a.result.status==='infeasible'))kind='feasibility';
      else if(both&&allowed[i]!==allowed[j])kind='threshold';
      else if((a.result.status==='error'||b.result.status==='error'||a.result.status==='unbounded'||b.result.status==='unbounded')&&a.result.status!==b.result.status)kind='unknown';
      if(kind){boundaries.push({from:i,to:j,kind});boundaryNodes.add(i);boundaryNodes.add(j);}
      if(both){const delta=Math.abs(a.result.objective-b.result.objective);if(!jump||delta>jump.delta)jump={from:i,to:j,delta};}
    }
    const axes=['x','y',...(atlas.parameters.w?['w']:[])];
    for(const key of axes)if(!['min','max','ignore'].includes(directions[key]))throw Error('Sentido de comparación de recursos inválido.');
    const candidates=cells.map((p,index)=>({p,index})).filter(({index})=>allowed[index]);
    function vector(p){return [p.result.objective,...axes.filter(a=>directions[a]!=='ignore').map(a=>p[a]*(directions[a]==='min'?-1:1))];}
    const vectors=candidates.map(({p})=>vector(p));
    const pareto=candidates.filter((_,i)=>!vectors.some((other,j)=>{
      if(i===j)return false;let strict=false;
      for(let k=0;k<other.length;k++){const epsilon=1e-9*Math.max(1,Math.abs(other[k]),Math.abs(vectors[i][k]));if(other[k]<vectors[i][k]-epsilon)return false;if(other[k]>vectors[i][k]+epsilon)strict=true;}
      return strict;
    })).map(c=>c.index);
    const ranked=candidates.map(({index,p})=>({index,objective:p.result.objective,margin:margin[index]})).sort((a,b)=>(b.margin??0)-(a.margin??0)||b.objective-a.objective||a.index-b.index);
    return {version:1,inputFingerprint:atlas.inputFingerprint,target,directions:{...directions},total:count,accepted:candidates.length,
      optimal:values.length,infeasible:cells.filter(p=>p.result.status==='infeasible').length,errors:cells.filter(p=>p.result.status==='error').length,unbounded:cells.filter(p=>p.result.status==='unbounded').length,
      range:values.length?{min:Math.min(...values),max:Math.max(...values)}:null,boundaries,boundaryNodes:[...boundaryNodes],margin,pareto,ranked,jump,
      notes:['Los recuentos y márgenes describen la malla calculada; no son probabilidades ni garantías fuera de ella.','El margen cuenta pasos de malla hasta la muestra más cercana que no cumple el umbral; sin muestras excluidas se informa como no determinado.','El frente de Pareto maximiza el objetivo y utiliza únicamente las direcciones paramétricas declaradas.']};
  }
  function compare(model,atlas,from,to){
    prepare(atlas);if(!Number.isInteger(from)||!Number.isInteger(to)||!atlas.cells[from]||!atlas.cells[to])throw Error('Fija dos muestras de esta malla.');
    const a=atlas.cells[from],b=atlas.cells[to],both=a.result.status==='optimal'&&b.result.status==='optimal';
    const rows=both?model.reactions.map(r=>{const av=a.result.fluxes?.[r.id],bv=b.result.fluxes?.[r.id];return {id:r.id,name:r.name,unit:C.fluxUnit(model,r.id),from:av??null,to:bv??null,delta:Number.isFinite(av)&&Number.isFinite(bv)?bv-av:null,reversed:Number.isFinite(av)&&Number.isFinite(bv)&&Math.abs(av)>1e-8&&Math.abs(bv)>1e-8&&av*bv<0};}).filter(r=>r.delta!==null).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||a.id.localeCompare(b.id)):[];
    return {from,to,fromStatus:a.result.status,toStatus:b.result.status,delta:both?b.result.objective-a.result.objective:null,rows,
      changed:rows.filter(r=>Math.abs(r.delta)>1e-8).length,reversed:rows.filter(r=>r.reversed).length,
      note:both?'Flujos de dos soluciones óptimas concretas; revisa FVA para interpretar soluciones alternativas.':'Sin dos soluciones óptimas no se calculan deltas numéricos.'};
  }
  function route(atlas,from,to,inputTarget,mode='shortest'){
    const {n,layers,count}=prepare(atlas),target=targetNumber(inputTarget);
    if(!Number.isInteger(from)||!Number.isInteger(to)||!atlas.cells[from]||!atlas.cells[to])throw Error('Selecciona origen A y destino B.');
    if(!['shortest','smooth'].includes(mode))throw Error('Modo de ruta inválido.');
    if(!admitted(atlas.cells[from],target)||!admitted(atlas.cells[to],target))return{status:'endpoint-excluded',indices:[],steps:null,reason:'A o B no tiene una solución óptima que cumpla el umbral.'};
    const values=atlas.cells.filter(p=>p.result.status==='optimal').map(p=>p.result.objective),span=Math.max(1e-9,Math.max(...values)-Math.min(...values));
    const distances=Array(count).fill(Infinity),previous=Array(count).fill(-1),visited=new Uint8Array(count);distances[from]=0;
    for(let step=0;step<count;step++){
      let current=-1;for(let i=0;i<count;i++)if(!visited[i]&&(current<0||distances[i]<distances[current]))current=i;
      if(current<0||!Number.isFinite(distances[current]))break;if(current===to)break;visited[current]=1;
      for(const next of neighbors(current,n,layers)){
        if(visited[next]||!admitted(atlas.cells[next],target))continue;
        const delta=Math.abs(atlas.cells[next].result.objective-atlas.cells[current].result.objective),cost=1+(mode==='smooth'?10*delta/span:0),distance=distances[current]+cost;
        if(distance<distances[next]-1e-10){distances[next]=distance;previous[next]=current;}
      }
    }
    if(!Number.isFinite(distances[to]))return{status:'disconnected',indices:[],steps:null,reason:'No hay conexión entre A y B mediante vecinos admitidos de esta malla. No determina lo que ocurre entre muestras.'};
    const indices=[];for(let i=to;i!==-1;i=previous[i]){indices.push(i);if(i===from)break;}indices.reverse();
    return{status:'found',indices,steps:indices.length-1,cost:distances[to],mode,target,minObjective:Math.min(...indices.map(i=>atlas.cells[i].result.objective)),
      note:'Itinerario paramétrico entre muestras adyacentes; no representa tiempo, una intervención experimental ni una trayectoria evolutiva.'};
  }
  return {prepare,neighbors,analyze,compare,route};
});
