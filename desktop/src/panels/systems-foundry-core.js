(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./cellforge-core'):root.CellForgeCore,typeof module==='object'&&module.exports?require('./simulation-studio-core'):root.SimulationStudioCore);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SystemsFoundryCore=api;
})(globalThis,function(C,S){
  'use strict';
  const VERSION='1.1.0',ENGINE=`foundry-${VERSION}/cellforge-${C.VERSION}/kinetic-rk4-1/sequence-1`;
  const clone=v=>JSON.parse(JSON.stringify(v));
  function stable(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(stable).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';}
  const bytes=v=>new TextEncoder().encode(stable(v)).byteLength;
  async function digest(v){const data=new TextEncoder().encode(stable(v));if(globalThis.crypto?.subtle)return Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',data)),x=>x.toString(16).padStart(2,'0')).join('');return require('node:crypto').createHash('sha256').update(data).digest('hex');}
  const numeric=(v,label)=>{if(typeof v!=='number'||!Number.isFinite(v))throw Error(label+' debe ser un número finito.');return v;};
  const Q=(kind,unit)=>({type:'quantity',kind,unit}),T=type=>({type});
  const equal=(a,b)=>a?.type===b?.type&&(a.type!=='quantity'||a.kind===b.kind&&a.unit===b.unit);
  const describe=t=>t?.type==='quantity'?`${t.kind} [${t.unit}]`:t?.type||'?';
  const quantity=(value,kind,unit)=>({...Q(kind,unit),value});
  const ref=(node,port='value')=>({node,port});
  const operations=['scalar','sequence','circuit','metabolic-model','kinetic-model','protein-properties','fba','kinetic','transform'];
  const schemas={
    'protein-properties':{sequence:[T('sequence'),true]},
    fba:{model:[T('metabolic-model'),true],capacity:[Q('factor','1'),false],cost:[Q('protein-cost','g/gDW'),false],atp:[Q('flux','mmol/gDW/h'),false],context:[T('circuit'),false]},
    kinetic:{model:[T('kinetic-model'),true],amplitude:[Q('factor','1'),false],context:[T('circuit'),false]}
  };
  function outputs(node,nodes){const p=node.params||{};
    switch(node.op){
      case 'scalar':numeric(p.value,'Valor');if(typeof p.kind!=='string'||typeof p.unit!=='string'||!p.kind||!p.unit||p.kind.length>80||p.unit.length>80)throw Error('Declara magnitud y unidad.');return{value:Q(p.kind,p.unit)};
      case 'sequence':if(!/^[ACDEFGHIKLMNPQRSTVWY]{1,20000}$/.test(p.sequence||''))throw Error('Secuencia estándar de 1 a 20.000 aa.');return{value:T('sequence')};
      case 'circuit':if(typeof p.code!=='string'||!p.code.trim()||p.code.length>100000)throw Error('Circuito vacío o demasiado grande.');return{value:T('circuit')};
      case 'metabolic-model':{const m=C.normalize(p.model);C.validateConfig(m,p.config);C.observations(m,p.data||[]);return{value:T('metabolic-model')};}
      case 'kinetic-model':S.validate(p);return{value:T('kinetic-model')};
      case 'protein-properties':return{mass:Q('mass','kDa'),length:Q('length','aa')};
      case 'fba':{const source=nodes.find(n=>n.id===node.inputs?.model?.node);if(source?.op!=='metabolic-model')throw Error('FBA necesita una fuente metabolic-model directa.');const m=C.normalize(source.params.model),c=C.validateConfig(m,source.params.config);return{objective:Q('flux',C.fluxUnit(m,c.objective)),pool:Q('protein-cost','g/gDW'),status:T('status'),solution:T('flux-solution')};}
      case 'kinetic':return{peak:Q('concentration','nM'),final:Q('concentration','nM'),auc:Q('exposure','nM*min'),series:T('trajectory')};
      case 'transform':numeric(p.slope,'Pendiente');numeric(p.intercept,'Intercepto');if(typeof p.reason!=='string'||p.reason.trim().length<12)throw Error('La transformación exige una justificación explícita (12 caracteres).');for(const k of ['inputKind','inputUnit','outputKind','outputUnit'])if(typeof p[k]!=='string'||!p[k]||p[k].length>80)throw Error('Falta '+k);return{value:Q(p.outputKind,p.outputUnit)};
      default:throw Error('Operación desconocida: '+node.op);
    }
  }
  function compile(input){
    const diagnostics=[],error=(node,message)=>diagnostics.push({severity:'error',node,message}),warn=(node,message)=>diagnostics.push({severity:'warning',node,message});let p;
    try{if(bytes(input)>8e6)throw Error('El programa supera 8 MB.');p=clone(input);if(p?.format!=='systems-foundry'||p.version!==1)throw Error('Se requiere un programa systems-foundry v1.');if(!Array.isArray(p.nodes)||!p.nodes.length||p.nodes.length>120)throw Error('Admite de 1 a 120 nodos.');if(!Array.isArray(p.requirements)||p.requirements.length>40)throw Error('Máximo de 40 requisitos.');}catch(e){error('program',e.message);return{ok:false,diagnostics,order:[],levels:[],nodes:[]};}
    if(p.nodes.some(n=>!n||typeof n!=='object'||Array.isArray(n)||n.inputs!=null&&(typeof n.inputs!=='object'||Array.isArray(n.inputs)))){error('program','Cada nodo y sus entradas deben ser objetos.');return{ok:false,diagnostics,order:[],levels:[],nodes:[]};}
    const ids=new Set(),types=Object.create(null),byId=Object.create(null);
    for(const n of p.nodes){if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(n.id)||ids.has(n.id)){error(String(n.id),'ID inválido o duplicado.');continue;}ids.add(n.id);byId[n.id]=n;try{if(!operations.includes(n.op))throw Error('Operación no admitida.');types[n.id]=outputs(n,p.nodes);if(n.op==='transform')warn(n.id,'Hipótesis explícita: '+n.params.reason);if(n.op==='circuit')warn(n.id,'BioScript como contexto de procedencia; no genera tasas cinéticas ni demandas metabólicas.');}catch(e){error(n.id,e.message);}}
    const deps=Object.create(null),outgoing=Object.create(null);for(const id of ids){deps[id]=[];outgoing[id]=[];}
    for(const n of p.nodes){if(!deps[n.id])continue;const schema=n.op==='transform'?{value:[Q(n.params?.inputKind,n.params?.inputUnit),true]}:schemas[n.op]||{};
      for(const [key,[expected,required]]of Object.entries(schema)){const r=n.inputs?.[key];if(!r){if(required)error(n.id,'Falta entrada '+key);continue;}const actual=types[r.node]?.[r.port];if(!actual)error(n.id,`Referencia inexistente ${r.node}.${r.port}`);else if(!equal(expected,actual))error(n.id,`${key}: espera ${describe(expected)}, recibe ${describe(actual)}. Usa una transformación declarada si tiene sentido científico.`);}
      for(const [key,r]of Object.entries(n.inputs||{})){if(!Object.hasOwn(schema,key))error(n.id,'Entrada no admitida: '+key);if(!r||!ids.has(r.node)){error(n.id,'Dependencia ausente en '+key);continue;}if(!deps[n.id].includes(r.node)){deps[n.id].push(r.node);outgoing[r.node].push(n.id);}}
    }
    const left=Object.fromEntries(Object.entries(deps).map(([id,d])=>[id,d.length])),levels=[],order=[];let wave=[...ids].filter(id=>!left[id]);
    while(wave.length){levels.push(wave);order.push(...wave);const next=[];for(const id of wave)for(const d of outgoing[id])if(--left[d]===0)next.push(d);wave=next;}
    if(order.length!==ids.size)error('graph','Dependencia circular entre: '+[...ids].filter(id=>left[id]>0).join(', '));
    const reqIds=new Set();for(const r of p.requirements){if(!r||!r.id||reqIds.has(r.id)){error('requirements','Identificador de requisito ausente o duplicado.');continue;}reqIds.add(r.id);const t=types[r.node]?.[r.port];if(t?.type!=='quantity'||t.unit!==r.unit)error(r.node,'El requisito '+r.id+' necesita una salida numérica en su unidad exacta.');if(r.min==null&&r.max==null)error(r.node,'Requisito sin límites: '+r.id);for(const k of ['min','max'])if(r[k]!=null&&!Number.isFinite(r[k]))error(r.node,'Límite no finito: '+r.id);if(r.min!=null&&r.max!=null&&r.min>r.max)error(r.node,'Límites invertidos: '+r.id);}
    if(p.search!=null)try{space(p,p.search.axes);}catch(e){error('search',e.message);}
    if(!p.requirements.length)warn('program','No hay requisitos: se ejecuta el programa, pero no hay criterio de aceptación.');
    return{ok:!diagnostics.some(d=>d.severity==='error'),diagnostics,program:p,nodes:p.nodes,order,levels,types,deps,outgoing,engine:ENGINE};
  }
  const masses={A:89.094,R:174.203,N:132.119,D:133.104,C:121.154,E:147.131,Q:146.146,G:75.067,H:155.156,I:131.175,L:131.175,K:146.189,M:149.208,F:165.192,P:115.132,S:105.093,T:119.119,W:204.228,Y:181.191,V:117.148};
  function evaluate(node,inputs){const p=node.params||{};
    switch(node.op){
      case 'scalar':return{value:quantity(p.value,p.kind,p.unit)};
      case 'sequence':return{value:{type:'sequence',sequence:p.sequence,source:p.source||'Usuario'}};
      case 'circuit':return{value:{type:'circuit',code:p.code,source:p.source||'BioScript'}};
      case 'metabolic-model':{const model=C.normalize(p.model);return{value:{type:'metabolic-model',model,config:C.validateConfig(model,p.config),data:C.observations(model,p.data||[])}};}
      case 'kinetic-model':return{value:{type:'kinetic-model',...S.validate(p),source:p.source||'Parámetros declarados'}};
      case 'protein-properties':{const s=inputs.sequence.sequence;return{mass:quantity((Array.from(s).reduce((v,a)=>v+masses[a],0)-(s.length-1)*18.015)/1000,'mass','kDa'),length:quantity(s.length,'length','aa')};}
      case 'transform':return{value:quantity(Number.isFinite(inputs.value.value)?numeric(p.slope*inputs.value.value+p.intercept,'Resultado de transformación'):null,p.outputKind,p.outputUnit),assumption:p.reason};
      case 'fba':{const {model,config,data}=inputs.model,c=clone(config);if(inputs.capacity)c.capacityScale=inputs.capacity.value;if(inputs.cost)c.proteinCost=inputs.cost.value;if(inputs.atp)c.atpDemand=inputs.atp.value;const unavailable=['capacity','cost','atp'].some(k=>inputs[k]&&!Number.isFinite(inputs[k].value));const solution=unavailable?{status:'unavailable',reason:'Una entrada cuantitativa no está disponible.'}:C.solve(model,c,data);return{objective:quantity(solution.status==='optimal'?solution.objective:null,'flux',C.fluxUnit(model,c.objective)),pool:quantity(solution.status==='optimal'?solution.poolUsed:null,'protein-cost','g/gDW'),status:{type:'status',value:solution.status},solution:{type:'flux-solution',...solution},context:inputs.context||null};}
      case 'kinetic':{const {model,config}=inputs.model,c=clone(config);if(inputs.amplitude&&!Number.isFinite(inputs.amplitude.value))return{peak:quantity(null,'concentration','nM'),final:quantity(null,'concentration','nM'),auc:quantity(null,'exposure','nM*min'),series:{type:'trajectory',status:'unavailable',points:[],reason:'Amplitud no disponible.'},context:inputs.context||null};if(inputs.amplitude)c.amplitude=inputs.amplitude.value;S.validate({model,config:c});const series=S.trajectory(model,c),m=S.metrics(series,c);return{peak:quantity(m.peak,'concentration','nM'),final:quantity(m.final,'concentration','nM'),auc:quantity(m.auc,'exposure','nM*min'),series:{type:'trajectory',unit:'nM',timeUnit:'min',points:series,metrics:m,seed:c.seed},context:inputs.context||null};}
      default:throw Error('Operación desconocida.');
    }
  }
  function requirements(program,artifacts){return program.requirements.map(r=>{const x=artifacts[r.node]?.[r.port],v=x?.value;return{...r,value:v??null,status:!Number.isFinite(v)?'unavailable':(r.min==null||v>=r.min-1e-9)&&(r.max==null||v<=r.max+1e-9)?'pass':'fail'};});}
  function affected(ir,node){const seen=new Set([node]),queue=[node];while(queue.length)for(const id of ir.outgoing[queue.shift()]||[])if(!seen.has(id)){seen.add(id);queue.push(id);}return [...seen];}
  function space(program,axes){if(!Array.isArray(axes)||!axes.length||axes.length>3)throw Error('Define de 1 a 3 ejes.');const ids=new Set();let total=1;const a=axes.map(x=>{if(ids.has(x.node)||program.nodes.find(n=>n.id===x.node)?.op!=='scalar')throw Error('Cada eje debe apuntar a un nodo escalar distinto.');ids.add(x.node);if(!Array.isArray(x.values)||!x.values.length||x.values.length>16||x.values.some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('Cada eje admite de 1 a 16 valores finitos.');total*=x.values.length;return clone(x);});if(total>256)throw Error('Máximo de 256 configuraciones por búsqueda.');let combinations=[{}];for(const axis of a)combinations=combinations.flatMap(row=>axis.values.map(v=>({...row,[axis.node]:v})));return{axes:a,total,combinations};}
  function apply(program,values){const p=clone(program);for(const [id,v]of Object.entries(values)){const n=p.nodes.find(n=>n.id===id);if(n?.op!=='scalar')throw Error('Parámetro no escalar: '+id);n.params.value=numeric(v,id);}return p;}
  function compare(before,after){const changes=[],outputs=[];for(const id of new Set([...before.program.nodes.map(n=>n.id),...after.program.nodes.map(n=>n.id)])){const a=before.program.nodes.find(n=>n.id===id),b=after.program.nodes.find(n=>n.id===id);if(stable(a||null)!==stable(b||null))changes.push({node:id,change:!a?'added':!b?'removed':'modified'});const av=before.artifacts[id]||{},bv=after.artifacts[id]||{};for(const port of new Set([...Object.keys(av),...Object.keys(bv)])){const x=av[port],y=bv[port];if(x?.type!=='quantity'&&y?.type!=='quantity')continue;const comparable=equal(x,y)&&Number.isFinite(x.value)&&Number.isFinite(y.value);outputs.push({node:id,port,before:x?.value??null,after:y?.value??null,unit:y?.unit||x?.unit,status:comparable?'comparable':'incompatible-or-unavailable',delta:comparable?y.value-x.value:null});}}return{before:before.id,after:after.id,changes,outputs};}
  function demo(){const m=C.demo();return{format:'systems-foundry',version:1,name:'Proteína · recursos · respuesta',nodes:[
    {id:'protein',op:'sequence',params:{sequence:'MSTAVALAGAAAAPVVAEK',source:'Secuencia ilustrativa; no implica actividad conocida'}},
    {id:'properties',op:'protein-properties',inputs:{sequence:ref('protein')}},
    {id:'cell',op:'metabolic-model',params:{model:m,config:C.config(m)}},
    {id:'capacity',op:'scalar',params:{value:1,kind:'factor',unit:'1',source:'Factor efectivo declarado; independiente de la estructura'}},
    {id:'atp',op:'scalar',params:{value:0,kind:'flux',unit:'mmol/gDW/h'}},
    {id:'metabolism',op:'fba',inputs:{model:ref('cell'),capacity:ref('capacity'),atp:ref('atp')}},
    {id:'expression_model',op:'kinetic-model',params:{model:clone(S.defaults),config:S.config(),source:'Modelo agregado ilustrativo de expresión'}},
    {id:'amplitude',op:'scalar',params:{value:1,kind:'factor',unit:'1'}},
    {id:'expression',op:'kinetic',inputs:{model:ref('expression_model'),amplitude:ref('amplitude')}}
  ],requirements:[{id:'productivity',node:'metabolism',port:'objective',min:1.5,unit:'mmol/gDW/h'},{id:'expression_peak',node:'expression',port:'peak',min:100,unit:'nM'}],search:{axes:[{node:'capacity',values:[.25,.5,1,1.5,2]},{node:'amplitude',values:[.5,1,2]}]}};}
  function coupledDemo(count=20){
    if(!Number.isInteger(count)||count<1||count>20)throw Error('De 1 a 20 escenarios.');
    const base=demo(),p={format:'systems-foundry',version:1,name:'Foundry Reactor · '+count+' escenarios acoplados',nodes:base.nodes.filter(n=>['protein','properties','cell','expression_model'].includes(n.id)),requirements:[]};
    for(let i=0;i<count;i++){
      const id='s'+String(i+1).padStart(2,'0'),capacity=.35+i*.065;
      p.nodes.push({id:id+'_capacity',op:'scalar',params:{value:capacity,kind:'factor',unit:'1'}},{id:id+'_atp',op:'scalar',params:{value:i*.12,kind:'flux',unit:'mmol/gDW/h'}},
        {id:id+'_fba',op:'fba',inputs:{model:ref('cell'),capacity:ref(id+'_capacity'),atp:ref(id+'_atp')}},
        {id:id+'_coupling',op:'transform',params:{inputKind:'flux',inputUnit:'mmol/gDW/h',outputKind:'factor',outputUnit:'1',slope:.4,intercept:.1,reason:'Acoplamiento afín ilustrativo declarado: amplitud = 0.4 × flujo + 0.1. No es una calibración biológica.'},inputs:{value:ref(id+'_fba','objective')}},
        {id:id+'_response',op:'kinetic',inputs:{model:ref('expression_model'),amplitude:ref(id+'_coupling')}});
      p.requirements.push({id:id+'_flux',node:id+'_fba',port:'objective',min:1.5,unit:'mmol/gDW/h'},{id:id+'_peak',node:id+'_response',port:'peak',min:200,unit:'nM'});
    }
    p.search={axes:[{node:'s01_capacity',values:[.25,.5,1,1.5]},...(count>1?[{node:'s02_capacity',values:[.25,.5,1,1.5]}]:[])]};return p;
  }
  return{VERSION,ENGINE,clone,stable,bytes,digest,compile,evaluate,requirements,affected,space,apply,compare,demo,coupledDemo,describe,operations};
});
