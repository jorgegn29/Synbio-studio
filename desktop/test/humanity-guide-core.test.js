const test = require('node:test');
const assert = require('node:assert/strict');
const guide = require('../src/panels/humanity-guide-core.js');
const purpose = require('../src/panels/design-purpose-core.js');
const worker = require('../src/panels/simulation-worker.js');

test('a purpose note sits beside a context passport and is not legal advice', () => {
  const passport = { host: 'E. coli K-12', medium: 'LB', temperatureC: 37 };
  const attached = purpose.withPassport(passport, 'human enhancement');
  assert.equal(attached.host, 'E. coli K-12');
  assert.equal(attached.purpose, 'human_enhancement');
  assert.match(attached.purposeNote, /not legal advice/);
  assert.match(attached.purposeNote, /does not create a protocol/);
  const unknown = purpose.diagnostic('clinic', 'en');
  assert.equal(unknown.severity, 'warning');
  assert.equal(unknown.code, 'W-PURPOSE');
});

test('the worker SSA repeats a seed and the vignette uses those counts', () => {
  const once = guide.finalsFromWorker(worker.runSSA, [11, 11]);
  assert.equal(once[0], once[1]);
  const finals = guide.finalsFromWorker(worker.runSSA, [11, 22, 33, 44]);
  assert.equal(finals.length, 4);
  assert.ok(new Set(finals).size > 1);
  const spread = guide.summarize(finals);
  const note = guide.quantumNote(spread, 'en', 'constitutive cassette', [11, 22, 33, 44]);
  assert.match(note.method, /mean/);
  assert.ok(note.couldNot.some((line) => line.includes('does not run a quantum backend')));
  const story = guide.year2050({
    circuit: 'constitutive cassette',
    species: 'proteinMature',
    spread,
    solver: 'desktop simulation-worker SSA',
  }, 'es');
  assert.match(story.disclaimer, /no es una predicción/);
  assert.match(story.scene, new RegExp(guide.formatCount(spread.mean)));
  const card = guide.aiLiteracy('en');
  assert.ok(card.doesNot.some((line) => line.includes('does not call a language model')));
});
