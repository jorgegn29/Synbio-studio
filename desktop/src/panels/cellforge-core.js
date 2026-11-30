(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CellForgeCore=api;})(globalThis,function(){
  'use strict';
  const VERSION='1.0.0', EPS=1e-8;
  const clone=v=>JSON.parse(JSON.stringify(v));
  const text=(v,n=500)=>String(v??'').trim().slice(0,n);
  function safeId(value){const id=text(value,120);if(!id||['__proto__','prototype','constructor'].includes(id))throw Error('Identificador vacío o reservado.');return id;}
  function number(v,label,min=-1e6,max=1e6){if(v===''||v===null||v===undefined||!Number.isFinite(Number(v))||Number(v)<min||Number(v)>max)throw Error(`Valor inválido: ${label} (${min}…${max}).`);return Number(v);}
  // Two-phase primal simplex. Solves max c.x, A.x <= b, x >= 0.
  // Phase I handles negative right-hand sides; Bland-style index tie breaks limit cycling.
  function lp(A,b,c){
    const m=b.length,n=c.length,D=Array.from({length:m+2},()=>new Float64Array(n+2));
    const B=Array.from({length:m},(_,i)=>n+i),N=Array.from({length:n+1},(_,i)=>i);N[n]=-1;
    for(let i=0;i<m;i++){for(let j=0;j<n;j++)D[i][j]=A[i][j];D[i][n]=-1;D[i][n+1]=b[i];}
    for(let j=0;j<n;j++)D[m][j]=-c[j];D[m+1][n]=1;
    let pivots=0;
    function pivot(r,s){
      if(++pivots>20000)throw Error('Límite de iteraciones del solver; revisa escalas y degeneración.');
      const inv=1/D[r][s];
      for(let i=0;i<m+2;i++)if(i!==r&&Math.abs(D[i][s])>1e-15){const f=D[i][s]*inv;for(let j=0;j<n+2;j++)if(j!==s)D[i][j]-=D[r][j]*f;}
      for(let j=0;j<n+2;j++)if(j!==s)D[r][j]*=inv;
      for(let i=0;i<m+2;i++)if(i!==r)D[i][s]*=-inv;
      D[r][s]=inv;[B[r],N[s]]=[N[s],B[r]];
    }
    function phase(p){
      const x=p===1?m+1:m;
      for(;;){let s=-1;
        for(let j=0;j<=n;j++)if(!(p===2&&N[j]===-1)&&(s===-1||D[x][j]<D[x][s]-EPS||(Math.abs(D[x][j]-D[x][s])<EPS&&N[j]<N[s])))s=j;
        if(s===-1||D[x][s]>=-EPS)return true;
        let r=-1;
        for(let i=0;i<m;i++)if(D[i][s]>EPS){const q=D[i][n+1]/D[i][s],old=r<0?Infinity:D[r][n+1]/D[r][s];if(q<old-EPS||(Math.abs(q-old)<EPS&&(r<0||B[i]<B[r])))r=i;}
        if(r===-1)return false;pivot(r,s);
      }
    }
    let r=0;for(let i=1;i<m;i++)if(D[i][n+1]<D[r][n+1])r=i;
    if(m&&D[r][n+1]<-EPS){pivot(r,n);if(!phase(1)||D[m+1][n+1]<-EPS||Math.abs(D[m+1][n+1])>EPS)return{status:'infeasible'};
      r=B.indexOf(-1);if(r!==-1){let s=-1;for(let j=0;j<=n;j++)if(Math.abs(D[r][j])>EPS&&(s<0||N[j]<N[s]))s=j;if(s>=0)pivot(r,s);}}
    if(!phase(2))return{status:'unbounded'};
    const x=Array(n).fill(0);for(let i=0;i<m;i++)if(B[i]>=0&&B[i]<n)x[B[i]]=D[i][n+1];
    return{status:'optimal',x,value:D[m][n+1],pivots};
  }
  function geneActive(rule,off=[]){
    if(!rule)return true;const tokens=rule.match(/\(|\)|[^\s()]+/g)||[],dead=new Set(off);let i=0;
    function atom(){const token=tokens[i++];if(token==='('){const v=or();if(tokens[i++]!==')')throw Error('Regla GPR con paréntesis incompletos.');return v;}if(!token||['and','or',')'].includes(token.toLowerCase()))throw Error('Regla GPR inválida.');return !dead.has(token);}
    function and(){let v=atom();while(tokens[i]?.toLowerCase()==='and'){i++;const next=atom();v=v&&next;}return v;}
    function or(){let v=and();while(tokens[i]?.toLowerCase()==='or'){i++;const next=and();v=v||next;}return v;}
    const value=or();if(i!==tokens.length)throw Error('Regla GPR no admitida. Usa and/or y paréntesis.');return value;
  }
  function normalize(raw){
    if(!raw||!Array.isArray(raw.reactions)||!Array.isArray(raw.metabolites)||!raw.reactions.length||raw.reactions.length>220||!raw.metabolites.length||raw.metabolites.length>250)throw Error('Importa un modelo JSON con 1–220 reacciones y 1–250 metabolitos.');
    const seen=new Set(),ids=new Set();
    const metabolites=raw.metabolites.map(m=>{const id=safeId(m.id);if(seen.has(id))throw Error('IDs de metabolitos vacíos o duplicados.');seen.add(id);return{id,name:text(m.name||id),compartment:text(m.compartment,40)};});
    const enzymes=(raw.enzymes||[]).map(e=>({id:safeId(e.id),name:text(e.name||e.id),mw:number(e.mw,'masa de enzima (kDa)',.1,5000),abundance:number(e.abundance,'abundancia (mmol/gDW)',0,10),source:text(e.source)}));
    if(enzymes.length>100||new Set(enzymes.map(e=>e.id)).size!==enzymes.length||enzymes.some(e=>!e.id))throw Error('IDs de enzimas inválidos o más de 100 enzimas.');
    const reactions=raw.reactions.map(r=>{const id=safeId(r.id);if(ids.has(id))throw Error('IDs de reacciones vacíos o duplicados.');ids.add(id);
      const lower=number(r.lower_bound??r.lower,'límite inferior'),upper=number(r.upper_bound??r.upper,'límite superior');if(lower>upper)throw Error(`Límites invertidos: ${id}.`);
      if(!r.metabolites||!Object.keys(r.metabolites).length)throw Error(`Estequiometría vacía: ${id}.`);
      const stoich={};for(const [key,value]of Object.entries(r.metabolites)){if(!seen.has(key))throw Error(`Metabolito desconocido: ${key}.`);stoich[key]=number(value,`coeficiente ${id}/${key}`);}
      const rule=text(r.gene_reaction_rule||'',2000);geneActive(rule);
      const enzyme=r.enzyme?text(r.enzyme,120):null;if(enzyme&&!enzymes.some(e=>e.id===enzyme))throw Error(`Enzima desconocida: ${enzyme}.`);
      return{id,name:text(r.name||id),subsystem:text(r.subsystem||'Sin ruta anotada'),metabolites:stoich,lower,upper,gene_reaction_rule:rule,enzyme,kcat:enzyme?number(r.kcat,'kcat s⁻¹',1e-4,1e7):null,objective_coefficient:number(r.objective_coefficient??0,'coeficiente objetivo')};
    });
    const objective=text(raw.objective||reactions.find(r=>r.objective_coefficient>0)?.id||'',120);if(!ids.has(objective))throw Error('Selecciona una reacción objetivo existente.');
    const reactionUnits={};for(const [id,unit]of Object.entries(raw.reactionUnits||{})){if(!ids.has(id)||!['h^-1','mmol/gDW/h'].includes(unit))throw Error('Unidad de reacción no admitida.');reactionUnits[id]=unit;}
    if(reactions.some(r=>r.enzyme&&reactionUnits[r.id]==='h^-1'))throw Error('La reacción de biomasa no admite un kcat molecular directo; parametriza sus reacciones metabólicas.');
    return{format:'cellforge-model',version:1,id:text(raw.id||'imported',120),name:text(raw.name||raw.id||'Modelo importado'),organism:text(raw.organism||'Sistema por documentar'),metabolites,reactions,enzymes,objective,
      reactionUnits,
      maintenance:raw.maintenance&&ids.has(raw.maintenance)?raw.maintenance:ids.has('ATPM')?'ATPM':null,provenance:{kind:['published','illustrative','user'].includes(raw.provenance?.kind)?raw.provenance.kind:'user',source:text(raw.provenance?.source||'JSON importado por el usuario'),url:/^https:\/\//.test(raw.provenance?.url||'')?text(raw.provenance.url,1000):''},assumptions:(raw.assumptions||[]).slice(0,30).map(x=>text(x))};
  }
  function config(model){return{objective:model.objective,pool:.15,proteinCost:0,atpDemand:0,capacityScale:1,activities:{},bounds:{},genesOff:[],uncertainty:20,seed:42};}
  function validateConfig(model,input){
    const c={...config(model),...clone(input)};if(!model.reactions.some(r=>r.id===c.objective))throw Error('Objetivo no reconocido.');
    for(const [key,min,max]of [['pool',0,5],['proteinCost',0,5],['atpDemand',0,1000],['capacityScale',.01,100],['uncertainty',0,80],['seed',1,2147483647]])c[key]=number(c[key],key,min,max);
    if(!Number.isInteger(c.seed))throw Error('La semilla debe ser entera.');
    for(const [id,v]of Object.entries(c.activities)){if(!model.enzymes.some(e=>e.id===id))throw Error(`Enzima no reconocida: ${id}`);c.activities[id]=number(v,id,0,100);}
    for(const [id,b]of Object.entries(c.bounds)){if(!model.reactions.some(r=>r.id===id))throw Error(`Reacción no reconocida: ${id}`);b.lower=number(b.lower,'límite inferior');b.upper=number(b.upper,'límite superior');if(b.lower>b.upper)throw Error('Límites invertidos.');}
    const genes=new Set(model.reactions.flatMap(r=>(r.gene_reaction_rule.match(/[^\s()]+/g)||[]).filter(g=>!['and','or'].includes(g.toLowerCase()))));
    if(!Array.isArray(c.genesOff)||c.genesOff.some(g=>!genes.has(g)))throw Error('Hay genes ausentes en las reglas del modelo.');
    if(c.atpDemand&&!model.maintenance)throw Error('El modelo no tiene una reacción de mantenimiento ATP declarada.');
    return c;
  }
  function observations(model,rows=[]){
    if(!Array.isArray(rows)||rows.length>300)throw Error('Máximo de 300 observaciones.');
    const seen=new Set();return rows.map(row=>{
      const kind=row.kind,id=text(row.id,120),role=row.role||'validation',unit=row.unit,key=kind+':'+id;
      if(!['flux','enzyme'].includes(kind)||!['constraint','calibration','validation'].includes(role)||seen.has(key))throw Error('Tipo, rol o ID duplicado de observación.');seen.add(key);
      if(!(kind==='flux'?model.reactions:model.enzymes).some(r=>r.id===id))throw Error(`Observación ajena al modelo: ${id}.`);
      if(unit!==(kind==='flux'?fluxUnit(model,id):'mmol/gDW'))throw Error(`Unidad incompatible para ${id}.`);
      if(kind==='enzyme'&&role!=='constraint')throw Error('Las abundancias enzimáticas se admiten como restricciones.');
      return{kind,id,role,unit,value:number(row.value,id,kind==='enzyme'?0:-1e6),sd:number(row.sd??0,'desviación estándar',0,1e6),source:text(row.source||'Medición importada')};
    });
  }
  function solve(model,input,data=[],options={}){
    const c=validateConfig(model,input),obs=observations(model,data),bounds=model.reactions.map(r=>({...c.bounds[r.id]||{lower:r.lower,upper:r.upper}}));
    if(c.proteinCost>c.pool+EPS)return{status:'infeasible',reason:'La carga proteica supera el pool disponible.'};
    model.reactions.forEach((r,i)=>{if(!geneActive(r.gene_reaction_rule,c.genesOff)){bounds[i]={lower:Math.max(bounds[i].lower,0),upper:Math.min(bounds[i].upper,0)};}if(r.id===model.maintenance)bounds[i].lower+=c.atpDemand;});
    for(const row of obs.filter(r=>r.kind==='flux'&&r.role==='constraint')){const b=bounds[model.reactions.findIndex(r=>r.id===row.id)];b.lower=Math.max(b.lower,row.value-2*row.sd);b.upper=Math.min(b.upper,row.value+2*row.sd);}
    if(bounds.some(b=>b.lower>b.upper+EPS))return{status:'infeasible',reason:'Las restricciones de reacción, genes o mediciones son incompatibles.'};
    const vars=[];bounds.forEach((b,i)=>{if(b.upper>0)vars.push({i,sign:1});if(b.lower<0)vars.push({i,sign:-1});});
    if(!vars.length)return{status:bounds.some(b=>b.lower>0||b.upper<0)?'infeasible':'optimal',objective:0,targetValue:0,fluxes:Object.fromEntries(model.reactions.map(r=>[r.id,0])),enzymeUsage:[],poolUsed:c.proteinCost,residual:0,violation:0,pivots:0};
    const A=[],b=[];const add=(row,rhs)=>{const scale=Math.max(1e-30,Math.abs(rhs),...row.map(Math.abs));A.push(row.map(x=>x/scale));b.push(rhs/scale);};
    const vector=(i,sign=1)=>vars.map(v=>v.i===i?v.sign*sign:0);
    model.reactions.forEach((r,i)=>{add(vector(i),bounds[i].upper);add(vector(i,-1),-bounds[i].lower);});
    model.metabolites.forEach(m=>{const row=vars.map(v=>(model.reactions[v.i].metabolites[m.id]||0)*v.sign);if(row.some(x=>x)){add(row,0);add(row.map(x=>-x),0);}});
    const pool=vars.map(()=>0),enzymeRows=[];
    for(const e of model.enzymes){const activity=(c.activities[e.id]??1)*c.capacityScale;
      const row=vars.map(v=>{const r=model.reactions[v.i];return r.enzyme===e.id?1/(3600*r.kcat):0;});
      const measured=obs.find(r=>r.kind==='enzyme'&&r.id===e.id),abundance=measured?measured.value:e.abundance;
      add(row,abundance*activity);row.forEach((v,i)=>pool[i]+=v*e.mw/(activity||1));
      enzymeRows.push({e,row,capacity:abundance*activity,activity});
    }
    if(model.enzymes.length)add(pool,c.pool-c.proteinCost);
    const target=options.target||c.objective,sign=options.minimize?-1:1;
    const coefficients=vars.map(v=>model.reactions[v.i].id===target?v.sign*sign:0);
    if(options.floor!==undefined){const row=vars.map(v=>model.reactions[v.i].id===c.objective?-v.sign:0);add(row,-options.floor);}
    const result=lp(A,b,coefficients);if(result.status!=='optimal')return{status:result.status,reason:'No hay solución compatible con el sistema de restricciones.'};
    const fluxes=Object.fromEntries(model.reactions.map((r,i)=>[r.id,vars.reduce((sum,v,j)=>sum+(v.i===i?v.sign*result.x[j]:0),0)]));
    const enzymeUsage=enzymeRows.map(({e,row,capacity,activity})=>{const used=row.reduce((s,v,i)=>s+v*result.x[i],0);return{id:e.id,used,capacity,fraction:capacity?used/capacity:0,mass:activity?used*e.mw/activity:0};});
    const residual=Math.max(0,...model.metabolites.map(m=>Math.abs(model.reactions.reduce((s,r)=>s+(r.metabolites[m.id]||0)*fluxes[r.id],0))));
    const violation=Math.max(0,...model.reactions.flatMap((r,i)=>[bounds[i].lower-fluxes[r.id],fluxes[r.id]-bounds[i].upper]),...A.map((row,i)=>row.reduce((s,v,j)=>s+v*result.x[j],0)-b[i]));
    if(residual>1e-5||violation>1e-5)throw Error('La solución no superó la comprobación numérica de balances y restricciones. Revisa escalas.');
    return{status:'optimal',objective:fluxes[c.objective],targetValue:fluxes[target],fluxes,enzymeUsage,poolUsed:enzymeUsage.reduce((s,e)=>s+e.mass,0)+c.proteinCost,residual,violation,pivots:result.pivots};
  }
  function contrast(result,rows){return rows.filter(r=>r.kind==='flux'&&r.role!=='constraint').map(r=>({...r,predicted:result.fluxes?.[r.id]??null,residual:result.fluxes?r.value-result.fluxes[r.id]:null}));}
  function run(raw,input,data=[],progress=()=>{}){
    const started=Date.now(),model=normalize(raw),c=validateConfig(model,input),rows=observations(model,data);progress('Balance de flujos y recursos');
    const base=solve(model,c,rows);if(base.status!=='optimal')return{engine:VERSION,modelId:model.id,config:c,base,elapsedMs:Date.now()-started};
    const sensitivity=[];for(const e of model.enzymes.slice(0,20)){const changed=solve(model,{...c,activities:{...c.activities,[e.id]:(c.activities[e.id]??1)*.8}},rows);sensitivity.push({id:e.id,status:changed.status,objective:changed.objective??null,delta:changed.status==='optimal'?changed.objective-base.objective:null});}
    progress('Frontera de recursos e incertidumbre');
    const frontier=[0,.1,.25,.5,.75,.9].map(fraction=>{const result=solve(model,{...c,proteinCost:c.proteinCost+(c.pool-c.proteinCost)*fraction},rows);return{fraction,proteinCost:c.proteinCost+(c.pool-c.proteinCost)*fraction,status:result.status,objective:result.objective??null};});
    let seed=c.seed>>>0;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const ensemble=model.enzymes.length?Array.from({length:24},()=>{const activities={};for(const e of model.enzymes)activities[e.id]=(c.activities[e.id]??1)*(1+(random()*2-1)*c.uncertainty/100);const r=solve(model,{...c,activities},rows);return{status:r.status,objective:r.objective??null};}):[];
    progress('Rangos alternativos de flujo');
    const focus=[c.objective,...model.reactions.filter(r=>r.enzyme).map(r=>r.id),...model.reactions.filter(r=>Math.abs(base.fluxes[r.id])>EPS).map(r=>r.id)].filter((x,i,a)=>a.indexOf(x)===i).slice(0,10);
    const fva=focus.map(id=>{const lo=solve(model,c,rows,{target:id,minimize:true,floor:base.objective-Math.max(1,Math.abs(base.objective))*1e-7}),hi=solve(model,c,rows,{target:id,floor:base.objective-Math.max(1,Math.abs(base.objective))*1e-7});return{id,min:lo.status==='optimal'?lo.targetValue:null,max:hi.status==='optimal'?hi.targetValue:null};});
    const values=ensemble.filter(r=>r.status==='optimal').map(r=>r.objective).sort((a,b)=>a-b);
    const coverage=model.reactions.filter(r=>r.enzyme).length/model.reactions.length;
    return{engine:VERSION,modelId:model.id,config:c,base,sensitivity,frontier,ensemble,band:values.length?{low:values[Math.floor((values.length-1)*.1)],high:values[Math.floor((values.length-1)*.9)],feasible:values.length,total:ensemble.length}:null,fva,contrast:contrast(base,rows),coverage,elapsedMs:Date.now()-started,
      assumptions:['Estado estacionario S·v = 0; balance de masa según la estequiometría importada.','FBA maximiza una reacción objetivo; los flujos óptimos pueden no ser únicos.','Las restricciones enzimáticas usan |v|/(3600·kcat) y un pool proteico en g/gDW.','Un catalizador efectivo por reacción; complejos e isoenzimas requieren una parametrización equivalente explícita.','La incertidumbre muestrea actividades independientes uniformes; no es un intervalo de confianza experimental.',...(model.enzymes.length?[]:['Sin parámetros enzimáticos: se ejecuta FBA; el pool proteico no limita el metabolismo.']),...model.assumptions],gaps:[...(coverage<1?[`Cobertura enzimática parcial: ${(100*coverage).toFixed(1)} % de reacciones.`]:[]),...(!rows.length?['Sin observaciones experimentales.']:[]),...(!rows.some(r=>r.role==='validation')?['Sin mediciones reservadas para validación.']:[]),...(model.provenance.kind==='illustrative'?['Parámetros ilustrativos; no representan un hospedador validado.']:[])]};
  }
  function calibrate(raw,c,data){const model=normalize(raw),rows=observations(model,data),train=rows.filter(r=>r.role==='calibration'),valid=rows.filter(r=>r.role==='validation');
    if(!model.enzymes.length||train.length<2||valid.length<1)throw Error('El ajuste necesita enzimas, dos flujos de calibración y al menos uno reservado para validación.');
    const trials=[.25,.5,.75,1,1.5,2,3,4].map(scale=>{const r=solve(model,{...c,capacityScale:scale},rows);const rmse=list=>r.status==='optimal'?Math.sqrt(list.reduce((s,p)=>s+(r.fluxes[p.id]-p.value)**2,0)/list.length):null;return{scale,status:r.status,trainRmse:rmse(train),validationRmse:rmse(valid)};}).filter(r=>r.status==='optimal').sort((a,b)=>a.trainRmse-b.trainRmse);
    if(!trials.length)throw Error('No hay candidatos de ajuste factibles.');return{best:trials[0],trials,training:train.length,validation:valid.length,note:'Ajuste de un factor global de capacidad sobre una rejilla. No identifica kcat individuales ni resuelve la no unicidad de FBA.'};}
  function demo(family='bacteria'){
    const cellfree=family==='cell-free';const metabolites=['carbon','precursor','atp','adp','nadph','nadp','product'].map(id=>({id,name:({carbon:'Carbono disponible',precursor:'Precursor',atp:'ATP',adp:'ADP',nadph:'NADPH',nadp:'NADP⁺',product:'Producto'})[id],compartment:'c'}));
    const rx=(id,name,metabolites,upper,enzyme=null,kcat=null,rule='')=>({id,name,metabolites,lower_bound:0,upper_bound:upper,enzyme,kcat,gene_reaction_rule:rule,subsystem:enzyme?'Conversión y biosíntesis':'Intercambio y recursos'});
    return normalize({id:cellfree?'demo-cellfree':'demo-bacteria',name:cellfree?'Cell-free · red ilustrativa':'Bacteria · red ilustrativa',organism:cellfree?'Sistema cell-free ilustrativo':'Bacteria genérica ilustrativa',objective:'EXPORT',maintenance:'ATPM',metabolites,
      enzymes:[{id:'E_ENERGY',name:'Generación de energía',mw:50,abundance:.0002,source:'Parámetro ilustrativo'},{id:'E_RED',name:'Regeneración NADPH',mw:40,abundance:.0001,source:'Parámetro ilustrativo'},{id:'E_SYN',name:'Síntesis de producto',mw:60,abundance:.00005,source:'Parámetro ilustrativo'}],
      reactions:[rx('CARBON','Entrada de carbono',{carbon:1},cellfree?5:10),rx('ADP','Reposición ADP',{adp:1},100),rx('NADP','Reposición NADP⁺',{nadp:1},100),rx('ENERGY','Conversión de carbono y energía',{carbon:-1,adp:-2,precursor:1,atp:2},100,'E_ENERGY',12,'gene_energy'),rx('REDOX','Regeneración del cofactor',{carbon:-1,nadp:-2,nadph:2},100,'E_RED',15,'gene_red'),rx('SYNTH','Síntesis dependiente de ATP y NADPH',{precursor:-1,atp:-1,nadph:-1,product:1,adp:1,nadp:1},100,'E_SYN',10,'gene_synA and (gene_synB or gene_synC)'),rx('EXPORT','Salida de producto',{product:-1},100),rx('ATPM','Demanda ATP',{atp:-1,adp:1},100),rx('PRECURSOR_OUT','Salida de precursor',{precursor:-1},100),rx('ATP_OUT','Disipación ATP',{atp:-1,adp:1},100)],provenance:{kind:'illustrative',source:'Red didáctica de CellForge, unidades mmol/gDW/h; para cell-free gDW es una normalización equivalente declarada.'},assumptions:['La red ilustra balances de recursos; no es una reconstrucción genómica ni predice productividad experimental.']});
  }
  function fingerprint(value){let h=2166136261;for(const c of JSON.stringify(value)){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return(h>>>0).toString(16).padStart(8,'0');}
  function fluxUnit(model,id){return model.reactionUnits?.[id]||'mmol/gDW/h';}
  function parseCsv(input){
    const text=String(input).replace(/^\uFEFF/,'');if(text.length>2e6)throw Error('CSV de más de 2 MB.');
    const delimiter=text.split(/\r?\n/)[0].includes(';')?';':',';
    const rows=[];let row=[],cell='',quoted=false;
    for(let i=0;i<text.length;i++){const ch=text[i];if(ch==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(!quoted&&(ch===delimiter||ch==='\n')){row.push(cell.trim());cell='';if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[];}}else if(ch!=='\r'||quoted)cell+=ch;}
    if(quoted)throw Error('Comillas sin cerrar.');row.push(cell.trim());if(row.some(Boolean))rows.push(row);
    if(rows.length<2||rows.length>301)throw Error('El CSV necesita cabecera y de 1 a 300 observaciones.');
    const headers=rows.shift();if(new Set(headers).size!==headers.length||rows.some(r=>r.length!==headers.length))throw Error('Cabeceras duplicadas o filas de distinta longitud.');
    const needed=['kind','id','value','sd','role','unit','source'];if(needed.some(k=>!headers.includes(k)))throw Error('Faltan columnas de la plantilla CellForge.');
    return rows.map(row=>{const r=Object.fromEntries(needed.map(k=>[k,row[headers.indexOf(k)]]));if(!r.source)throw Error('Cada observación necesita una fuente declarada.');return r;});
  }
  return{VERSION,lp,normalize,config,validateConfig,geneActive,observations,solve,run,calibrate,demo,clone,fingerprint,parseCsv,fluxUnit};
});
