const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../src/panels/construct-forensics-core.js');

test('synthetic forensic batch matches rotation and reverse strand, and flags the other design', () => {
  const project = core.demo();
  assert.equal(project.demo, true);
  assert.equal(project.references.length, 2);
  assert.equal(project.samples.length, 9);
  const rows = core.run(project);
  assert.equal(rows.length, 9);
  assert.equal(rows[0].verdict, 'match');
  assert.deepEqual(rows[0].exact, [0]);
  assert.equal(rows[1].verdict, 'match');
  assert.deepEqual(rows[1].exact, [0]);
  assert.equal(rows[2].verdict, 'alternate');
  assert.deepEqual(rows[2].exact, [1]);
  assert.equal(rows[6].verdict, 'partial');
});

test('GenBank parser keeps a circular locus and its feature coordinates', () => {
  const text = [
    'LOCUS       DEMO                     120 bp    DNA     circular SYN 01-JAN-2026',
    'FEATURES             Location/Qualifiers',
    '     misc_feature    1..40',
    '                     /label="block"',
    'ORIGIN',
    '        1 acgttgcaac gttgcaacgt tgcaacgttg caacgttgca acgttgcaac gttgcaacgt',
    '       61 tgcaacgttg caacgttgca acgttgcaac gttgcaacgt tgcaacgttg caacgttgca',
    '//',
  ].join('\n');
  const [record] = core.parse(text, 'fixture');
  assert.equal(record.name, 'DEMO');
  assert.equal(record.topology, 'circular');
  assert.equal(record.sequence.length, 120);
  assert.equal(record.features[0].name, 'block');
  assert.deepEqual(record.features[0].segments, [[0, 40]]);
});
