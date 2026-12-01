const test = require('node:test');
const assert = require('node:assert/strict');
const foundry = require('../src/panels/systems-foundry-core.js');

test('a sequence node feeds protein properties and a unit mismatch is rejected', () => {
  const program = {
    format: 'systems-foundry',
    version: 1,
    nodes: [
      { id: 'seq', op: 'sequence', params: { sequence: 'ACDEFGHIKLMNPQRSTVWY' } },
      { id: 'props', op: 'protein-properties', inputs: { sequence: { node: 'seq', port: 'value' } } },
    ],
    requirements: [{ id: 'length', node: 'props', port: 'length', unit: 'aa', min: 1, max: 30 }],
  };
  const compiled = foundry.compile(program);
  assert.equal(compiled.ok, true);
  assert.deepEqual(compiled.order, ['seq', 'props']);

  const broken = foundry.compile({
    ...program,
    requirements: [{ id: 'length', node: 'props', port: 'length', unit: 'kDa', min: 1 }],
  });
  assert.equal(broken.ok, false);
});
