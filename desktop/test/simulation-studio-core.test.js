const test = require('node:test');
const assert = require('node:assert/strict');
const sim = require('../src/panels/simulation-studio-core.js');

function input() {
  return {
    model: { ...sim.defaults },
    config: sim.config(),
  };
}

test('a pulse is silent before it starts and the trajectory stays finite', () => {
  const { model, config } = sim.validate(input());
  assert.equal(sim.stimulus(config.start - 1, config), 0);
  assert.equal(sim.stimulus(config.start, config), config.amplitude);
  assert.equal(sim.stimulus(config.start + config.duration, config), 0);
  const series = sim.trajectory(model, config);
  assert.ok(series.length > 10);
  for (const point of series) {
    for (const key of ['value', 'mrna', 'total', 'input']) {
      assert.equal(Number.isFinite(point[key]), true);
      assert.ok(point[key] >= -1e-9);
    }
  }
  assert.equal(series[0].input, 0);
  assert.ok(series.at(-1).t === config.horizon);
});

test('a non-positive transcription rate is rejected', () => {
  const bad = input();
  bad.model.k_txn = 0;
  assert.throws(() => sim.validate(bad), /k_txn/);
});
