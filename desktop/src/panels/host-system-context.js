(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HostSystemContext = api;
})(globalThis, function () {
  'use strict';
  const PREFIX = '// @synbio-host-v1 ';
  const RATES = ['k_txn', 'k_tln', 'd_mRNA', 'd_protein', 'k_mat', 'molToNM'];
  const text = (value, max = 1500) => String(value ?? '').trim().slice(0, max);
  function normalize(input) {
    if (!input || input.version !== 1 || !input.organism?.name) throw new Error('Dossier de sistema no reconocido.');
    const organism = { name: text(input.organism.name, 140), category: text(input.organism.category, 100), desc: text(input.organism.desc, 500), bsl: Number(input.organism.bsl) || 1 };
    if (!Number.isInteger(organism.bsl) || organism.bsl < 1 || organism.bsl > 4) throw new Error('Nivel BSL del sistema inválido.');
    const settings = { compartment: input.settings?.compartment === 'plastid' ? 'plastid' : 'nuclear', template: input.settings?.template === 'rna' ? 'rna' : 'dna', t7: input.settings?.t7 === true,
      expression: ['unspecified', 'host', 'viral'].includes(input.settings?.expression) ? input.settings.expression : 'unspecified' };
    const brief = { objective: text(input.brief?.objective), readout: text(input.brief?.readout, 200), unit: text(input.brief?.unit, 80), criterion: text(input.brief?.criterion), evidence: text(input.brief?.evidence) };
    const decisions = Object.fromEntries(Object.entries(input.decisions || {}).filter(([key, value]) => /^\w{1,50}$/.test(key) && ['pending', 'documented', 'not-applicable'].includes(value)));
    let model = null;
    if (input.model) {
      model = { evidence: text(input.model.evidence) };
      if (!model.evidence) throw new Error('Indica la fuente o justificación de los parámetros del modelo.');
      for (const key of RATES) {
        const value = Number(input.model[key]);
        if (!Number.isFinite(value) || value <= 0 || value > (key === 'molToNM' ? 1e6 : 50)) throw new Error(`Parámetro del sistema inválido: ${key}.`);
        model[key] = value;
      }
    }
    return { version: 1, organism, settings, brief, decisions, model, declaredToken: text(input.declaredToken, 180) };
  }
  function key(input) {
    const c = normalize(input);
    return JSON.stringify([c.organism.name, c.organism.category, c.settings.compartment, c.settings.template, c.settings.expression, c.settings.t7]);
  }
  function read(source) {
    const lines = String(source || '').split(/\r?\n/).filter((line) => line.startsWith(PREFIX));
    if (!lines.length) return null;
    if (lines.length !== 1 || lines[0].length > 64000) throw new Error('El archivo contiene un dossier duplicado o demasiado grande.');
    let data;
    try { data = JSON.parse(lines[0].slice(PREFIX.length)); } catch { throw new Error('El dossier del sistema contiene JSON incompleto.'); }
    const c = normalize(data);
    const tokens = [...String(source).replace(/\/\/[^\r\n]*/g, '').matchAll(/^\s*organism\s*:\s*([^\s}]+)/gm)];
    if (tokens.length !== 1 || c.declaredToken !== tokens[0][1]) throw new Error('El organismo del circuito cambió. Vuelve a guardar su dossier para sincronizar el sistema.');
    const host = String(source).replace(/\/\/[^\r\n]*/g, '').match(/^\s*host\s*:\s*"([^"\r\n]+)"/m);
    if (host && host[1] !== c.declaredToken) throw new Error('Las declaraciones host y organism no coinciden con el dossier.');
    return c;
  }
  function attach(source, input, token) {
    if ([...String(source).replace(/\/\/[^\r\n]*/g, '').matchAll(/\bcircuit\s+\w+\s*\{/g)].length !== 1) throw new Error('El dossier se guarda en un BioScript con un único circuito.');
    if (!/^[A-Za-z_]\w*$/.test(token)) throw new Error('Identificador de hospedador inválido.');
    const c = normalize({ ...input, declaredToken: token });
    let body = String(source).split(/\r?\n/).filter((line) => !line.startsWith(PREFIX)).join('\n');
    const declarations = [...body.matchAll(/^\s*organism\s*:[^\r\n]+/gm)];
    if (declarations.length > 1) throw new Error('El circuito contiene varios organismos declarados.');
    if (declarations.length) body = body.replace(/^([ \t]*)organism\s*:[^\r\n]+/m, `$1organism: ${token}`);
    else body = body.replace(/(\bcircuit\s+\w+\s*\{)/, `$1\n    organism: ${token}`);
    body = body.replace(/^([ \t]*)host\s*:\s*"[^"\r\n]+"[^\r\n]*/m, `$1host: "${token}";`);
    if (/^\s*biosafety\s*:/m.test(body)) body = body.replace(/^(\s*biosafety\s*:\s*BSL-)([1-4])/m, (_match, prefix, oldLevel) => prefix + Math.max(Number(oldLevel), c.organism.bsl));
    else body = body.replace(/^([ \t]*organism\s*:[^\r\n]+)/m, `$1\n    biosafety: BSL-${c.organism.bsl}`);
    return PREFIX + JSON.stringify(c) + '\n' + body;
  }
  function plan(org, family) {
    const shared = [
      { id: 'identity', title: 'Identidad del material', detail: `Documentar origen, identidad y versión de ${org.name}.` },
      { id: 'architecture', title: 'Arquitectura del circuito', detail: 'Revisar promotor, inicio de traducción, CDS y terminación con evidencia del sistema.' },
      { id: 'measurement', title: 'Medición y criterio', detail: 'Definir señal, unidad, controles y criterio de aceptación antes de interpretar resultados.' },
    ];
    const specific = {
      bacteria: [{ id: 'strain', title: 'Contexto de la cepa', detail: 'Documentar el genotipo relevante, la maquinaria de expresión y el mantenimiento del constructo.' }],
      plant: [{ id: 'compartment', title: 'Tejido y compartimento', detail: 'Conservar el tejido o material de partida y el compartimento nuclear o plastidial del diseño.' }, { id: 'processing', title: 'Procesamiento de RNA y producto', detail: 'Revisar los elementos de procesamiento y localización requeridos por la función prevista.' }],
      'cell-free': [{ id: 'extract', title: 'Composición del sistema', detail: 'Registrar kit, variante, lote, tipo de plantilla y maquinaria incluida.' }, { id: 'resources', title: 'Alcance del modelo', detail: 'Evaluar agotamiento de recursos y duración útil de la reacción antes de extrapolar una trayectoria.' }],
      insect: [{ id: 'expression', title: 'Modalidad de expresión', detail: 'Distinguir expresión con maquinaria celular de un sistema asociado a baculovirus.' }, { id: 'processing', title: 'Producto y localización', detail: 'Documentar la localización y el procesamiento que exige el producto.' }],
      yeast: [{ id: 'strain', title: 'Cepa y cassette', detail: 'Registrar la cepa, la arquitectura de expresión y cómo se mantiene el cassette.' }, { id: 'processing', title: 'Producto y secreción', detail: 'Revisar localización, secreción y procesamiento según el objetivo.' }],
      mammalian: [{ id: 'line', title: 'Línea y modalidad', detail: 'Conservar identidad de la línea y modalidad de expresión del constructo.' }, { id: 'processing', title: 'Producto y contexto celular', detail: 'Documentar localización, procesamiento y readout específicos de la línea.' }],
      unknown: [{ id: 'system', title: 'Maquinaria por documentar', detail: 'Definir el sistema de expresión antes de interpretar el circuito.' }],
    };
    return { role: text(org.desc, 500) || 'Objetivo del sistema por definir', tasks: [...shared, ...(specific[family] || specific.unknown)] };
  }
  return { PREFIX, RATES, normalize, read, attach, key, plan };
});
