const test = require('node:test');
const assert = require('node:assert/strict');
const cellforge = require('../src/panels/cellforge-core.js');

test('the illustrative bacterial network exports product and a gene knockout blocks synthesis', () => {
  const model = cellforge.demo('bacteria');
  const open = cellforge.solve(model, cellforge.config(model));
  assert.equal(open.status, 'optimal');
  assert.ok(open.fluxes.EXPORT > 0);
  assert.ok(open.residual < 1e-5);

  const knocked = cellforge.solve(model, { ...cellforge.config(model), genesOff: ['gene_synA'] });
  assert.equal(knocked.status, 'optimal');
  assert.ok(Math.abs(knocked.fluxes.SYNTH) < 1e-8);
  assert.ok(Math.abs(knocked.fluxes.EXPORT) < 1e-8);
});

test('an and/or gene rule follows the written logic', () => {
  assert.equal(cellforge.geneActive('gene_synA and (gene_synB or gene_synC)', []), true);
  assert.equal(cellforge.geneActive('gene_synA and (gene_synB or gene_synC)', ['gene_synA']), false);
  assert.equal(cellforge.geneActive('gene_synA and (gene_synB or gene_synC)', ['gene_synB', 'gene_synC']), false);
  assert.equal(cellforge.geneActive('gene_synA and (gene_synB or gene_synC)', ['gene_synB']), true);
});
