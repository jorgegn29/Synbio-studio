(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.TranslationalEvidenceCore = api;
})(globalThis, function () {
  'use strict';
  const clean = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
  function fresh() { return { id: `case-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: 'Hipótesis por definir', hypothesis: '', endpoint: '', model: '', decision: 'pending', rationale: '', counterSearch: false, target: null, disease: null, association: null, evidence: [] }; }
  function validate(input) {
    if (input?.format !== 'synbio-translational-evidence' || input.version !== 1 || !Array.isArray(input.cases) || input.cases.length > 20 || !input.cases.length) throw new Error('El proyecto debe contener de 1 a 20 casos de Atlas Evidence v1.');
    const seen = new Set();
    const cases = input.cases.map((item) => {
      const id = clean(item.id, 120); if (!id || seen.has(id)) throw new Error('Identificadores de caso inválidos o duplicados.'); seen.add(id);
      const entity = (value, type) => {
        if (!value) return null;
        if (!(type === 'target' ? /^ENSG\d+$/ : /^[A-Za-z]+_\d+$/).test(value.id)) throw new Error('Identificador de entidad no reconocido.');
        return { id: value.id, name: clean(value.name, 250) };
      };
      if (!Array.isArray(item.evidence) || item.evidence.length > 100) throw new Error('Cada caso admite hasta 100 referencias.');
      const keys = new Set();
      const evidence = item.evidence.map((paper) => {
        const key = clean(paper.key, 180); if (!key || keys.has(key)) throw new Error('Referencias duplicadas.'); keys.add(key);
        const url = clean(paper.url, 1000);
        if (!/^https:\/\/(europepmc\.org|doi\.org)\//.test(url)) throw new Error('Enlace de referencia no reconocido.');
        return { key, title: clean(paper.title, 1000), year: clean(paper.year, 20), authors: clean(paper.authors, 600), url,
          query: clean(paper.query, 500), retrievedAt: clean(paper.retrievedAt, 60), stance: ['supports','challenges','unclear'].includes(paper.stance) ? paper.stance : 'unclear', note: clean(paper.note) };
      });
      let association = null;
      if (item.association) {
        const score = Number(item.association.score);
        if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error('Score de asociación inválido.');
        association = { targetId: clean(item.association.targetId, 80), diseaseId: clean(item.association.diseaseId, 80), score,
          sources: (item.association.sources || []).slice(0, 100).map((s) => {
            const value = Number(s.score); if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Score de fuente inválido.');
            return { id: clean(s.id, 100), score: value };
          }), retrievedAt: clean(item.association.retrievedAt, 60) };
      }
      const target = entity(item.target, 'target'); const disease = entity(item.disease, 'disease');
      if (association && (association.targetId !== target?.id || association.diseaseId !== disease?.id)) throw new Error('La asociación no corresponde a las entidades del caso.');
      return { id, title: clean(item.title, 200), hypothesis: clean(item.hypothesis), endpoint: clean(item.endpoint, 500), model: clean(item.model, 500),
        decision: ['pending','advance','hold','stop'].includes(item.decision) ? item.decision : 'pending', rationale: clean(item.rationale), counterSearch: item.counterSearch === true, target, disease, association, evidence };
    });
    return { format: input.format, version: 1, cases };
  }
  function gaps(item) {
    return [[!item.hypothesis,'Hipótesis explícita'],[!item.target || !item.disease,'Diana y enfermedad identificadas'],[!item.endpoint,'Readout y criterio de decisión'],[!item.model,'Modelo de validación'],[!item.evidence.length,'Referencias revisables'],[!item.counterSearch,'Búsqueda de evidencia contraria revisada'],[!item.rationale,'Justificación de la decisión']].filter(([missing])=>missing).map(([,label])=>label);
  }
  function changeEntity(item, type, entity) {
    const changed = item[type]?.id !== entity.id;
    if (changed && item.evidence.length) throw new Error('Este caso ya tiene evidencia revisada. Crea otro caso para estudiar una pareja diferente.');
    item[type] = { id: entity.id, name: entity.name }; if (changed) { item.association = null; item.decision = 'pending'; item.counterSearch = false; }
  }
  return { fresh, validate, gaps, changeEntity };
});
