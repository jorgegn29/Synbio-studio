(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HostCircuitCore = api;
})(globalThis, function () {
  'use strict';
  const VERSION = 1;
  function profile(org, settings = {}) {
    const name = String(org.name || ''); const category = String(org.category || '');
    const text = `${name} ${category}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    let family = 'unknown'; let translation = 'unknown'; let transcription = 'Por documentar';
    if (/cell.free|extract|reticulocyte|pure system/.test(text)) {
      family = 'cell-free'; translation = /wheat|reticulocyte/.test(text) ? 'eukaryotic' : /pure system|e\.?\s*coli/.test(text) ? 'bacterial' : 'unknown';
      transcription = /pure system/.test(text) ? 'T7 según composición del sistema' : 'Depende del extracto y del kit';
    } else if (/plant|arabidopsis|nicotiana|chlamydomonas|physcomitrella/.test(text)) {
      family = 'plant'; translation = settings.compartment === 'plastid' ? 'plastid' : 'eukaryotic'; transcription = settings.compartment === 'plastid' ? 'Plástido; promotor específico' : 'Expresión nuclear';
    } else if (/insect|sf9|spodoptera|drosophila|\bs2\b/.test(text)) {
      family = 'insect'; translation = 'eukaryotic'; transcription = /sf9/.test(text) ? 'Sistema de expresión Sf9 por declarar' : 'Sistema de expresión S2 por declarar';
      if (settings.expression === 'host') transcription = 'Expresión con maquinaria celular declarada';
      if (settings.expression === 'viral') transcription = 'Sistema asociado a baculovirus declarado';
    } else if (/levadur|cerevisiae|pastoris|komagataella|lipolytica|marxianus|pombe/.test(text)) {
      family = 'yeast'; translation = 'eukaryotic'; transcription = 'Expresión nuclear de levadura';
    } else if (/mamifer|hek293|cho.k1|hela|jurkat|ipsc/.test(text)) {
      family = 'mammalian'; translation = 'eukaryotic'; transcription = 'Expresión nuclear de mamífero';
    } else if (/bacter|e.?\s?coli|subtilis|putida|glutamicum|natriegens|synechocystis|mycoplasma/.test(text)) {
      family = 'bacteria'; translation = 'bacterial'; transcription = 'ARN polimerasa del hospedador';
    }
    return { name, family, translation, transcription, compartment: settings.compartment || 'nuclear', ecoli: /e\.?\s*coli/.test(text), de3: /bl21.*de3/.test(text), pure: /pure system/.test(text), specialCode: /mycoplasma/.test(text) };
  }
  function parts(source) {
    const items = [];
    String(source).split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/\/\/.*$/, '').trim();
      const match = line.match(/^(promoter|rbs|kozak|kozak_sequence|gene|cds|reporter|terminator|polyA|poly_a|ires)(?:\s*:\s*|\s+)([^\s,}:;]+)/i);
      if (match) items.push({ type: match[1].toLowerCase(), name: match[2], line: i + 1 });
      else if (line.includes('->')) line.split('->').map((s) => s.trim().replace(/[{};]/g, '')).filter(Boolean).forEach((name) => items.push({ type: /^BBa_J|^pT7$|^pBAD$|^BBa_R/i.test(name) ? 'promoter' : /^BBa_B003/.test(name) ? 'rbs' : /^BBa_B001/.test(name) ? 'terminator' : 'cds', name, line: i + 1 }));
    });
    return items;
  }
  function audit(source, org, settings = {}) {
    const p = profile(org, settings); const items = parts(source); const findings = [];
    const add = (status, title, detail, part = null) => findings.push({ status, title, detail, part: part?.name || '', line: part?.line || null });
    const has = (types) => items.some((item) => types.includes(item.type));
    if (!items.length) add('missing', 'Sin partes analizables', 'Abre un circuito BioScript o pega su contenido para comprobar la arquitectura.');
    if (p.family === 'unknown') add('review', 'Sistema sin perfil conocido', 'Documenta la maquinaria de transcripción y traducción antes de interpretar compatibilidad.');
    const rna = p.family === 'cell-free' && settings.template === 'rna';
    if (!rna && !has(['promoter'])) add('missing', 'Promotor sin declarar', 'Selecciona un promotor respaldado para este sistema y contexto.');
    if (!has(['gene', 'cds', 'reporter'])) add('missing', 'CDS sin declarar', 'Identifica qué región codificante expresa el circuito.');
    if (p.translation === 'bacterial' && !has(['rbs'])) add('missing', 'Inicio de traducción sin declarar', 'Revisa el RBS y su contexto en la secuencia.');
    if (p.translation === 'eukaryotic' && !has(['kozak', 'kozak_sequence', 'ires'])) add('review', 'Inicio de traducción eucariota', 'Revisa el contexto de inicio de traducción o el mecanismo alternativo documentado.');
    for (const item of items) {
      if (/TODO|PENDING|PLACEHOLDER/i.test(item.name)) { add('missing', 'Parte pendiente de seleccionar', 'Sustituye este identificador por una parte con evidencia para el sistema.', item); continue; }
      const bacterialProm = /^(BBa_J231\d+|BBa_R00\d+|pBAD|pTrc)$/i.test(item.name);
      const bacterialTerm = /^BBa_B001/i.test(item.name);
      const t7 = /^(p?T7|T7_promoter|T7_consensus)$/i.test(item.name);
      if (p.translation === 'eukaryotic' && (item.type === 'rbs' || bacterialProm || bacterialTerm)) add('conflict', 'Elemento bacteriano en arquitectura eucariota', 'Este elemento no establece por sí solo la función equivalente en el sistema elegido. Revisa la unidad de expresión.', item);
      else if (item.type === 'promoter' && bacterialProm && !p.ecoli) add('review', 'Promotor de referencia E. coli', 'El catálogo no demuestra aquí su actividad en esta especie o extracto.', item);
      if (t7 && !rna) add(p.de3 || (p.pure && p.translation === 'bacterial') || settings.t7 ? 'context' : 'missing', 'Dependencia de T7 RNAP', p.de3 ? 'La cepa declarada contiene DE3; confirma expresión e inducción en tu contexto.' : settings.t7 ? 'T7 RNAP declarada por el usuario; conserva la evidencia del sistema.' : p.pure ? 'Confirma que la variante del sistema incluye T7 RNAP.' : 'Declara la disponibilidad de T7 RNAP. El promotor T7 depende de esta maquinaria.', item);
      if (/polyhedrin|p10|pPolh/i.test(item.name)) add(p.family === 'insect' && settings.expression === 'host' ? 'conflict' : 'review', 'Promotor asociado a baculovirus', 'Documenta el sistema viral y el contexto de expresión; la línea celular por sí sola no acredita esa maquinaria.', item);
      if (item.type === 'promoter' && !bacterialProm && !t7 && !/polyhedrin|p10|pPolh/i.test(item.name)) add('review', 'Actividad del promotor por documentar', 'Aporta evidencia específica del hospedador, compartimento y constructo.', item);
    }
    if (p.family === 'plant') add('review', 'Compartimento de expresión', p.translation === 'plastid' ? 'Analizando contexto plastidial: revisa promotor, UTR y regulación del plástido concreto.' : 'Analizando expresión nuclear: revisa procesamiento de RNA y señal de terminación eucariota.');
    if (p.family === 'cell-free') add('review', rna ? 'Plantilla de RNA' : 'Plantilla de ADN', rna ? 'La traducción depende del extracto y del contexto del RNA; un promotor no es necesario en el RNA aportado.' : 'Documenta la maquinaria de transcripción incluida en el kit. Un extracto no equivale automáticamente a otro.');
    if (p.specialCode) add('review', 'Código genético dependiente de la especie', 'Mycoplasma puede utilizar un código distinto del estándar. Verifica el código aplicable antes de traducir la CDS.');
    const conflicts = findings.filter((f) => f.status === 'conflict').length;
    const missing = findings.filter((f) => f.status === 'missing').length;
    return { profile: p, items, findings, conflicts, missing, status: conflicts ? 'Conflictos de arquitectura' : missing ? 'Faltan elementos o contexto' : 'Requiere evidencia del sistema' };
  }
  function starter(org) {
    const p = profile(org);
    if (p.ecoli && p.family === 'bacteria') return ['    promoter: BBa_J23100', '    rbs: BBa_B0034', '    gene: BBa_E0040', '    terminator: BBa_B0015'];
    return [`    // Borrador para ${org.name}; selecciona partes documentadas antes de compilar.`, '    promoter: TODO_PROMOTER', p.translation === 'bacterial' ? '    rbs: TODO_RBS' : '    // Declarar contexto de inicio de traduccion especifico del sistema', '    gene: TODO_CDS', '    terminator: TODO_TERMINATION'];
  }
  return { VERSION, profile, parts, audit, starter };
});
