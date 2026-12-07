import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from './compiler';
import { INVERTER_SOURCE } from './studio-model';
import { simulate, simulateSpread } from './simulator';

const SOURCE = `circuit Cassette {
  pConst -> rbs_strong -> GFP -> term_B0015
}
`;

test('a fixed seed repeats a Gillespie trajectory', () => {
  const circuit = compile(SOURCE).circuits[0];
  assert.ok(circuit);
  const params = { totalTime: 200, maxSteps: 400, seed: 11 };
  const first = simulate(circuit, params);
  const second = simulate(circuit, params);
  assert.deepEqual(first.points, second.points);
  assert.ok(first.totalReactions > 0);
});

test('different seeds of the TetR inverter are not one identical count', () => {
  const circuit = compile(INVERTER_SOURCE).circuits[0];
  assert.ok(circuit);
  const report = simulateSpread(circuit, [11, 22, 33, 44], { totalTime: 400, maxSteps: 800 });
  assert.equal(report.species.length > 0, true);
  assert.equal(report.values.length, 4);
  assert.equal(new Set(report.values).size > 1, true);
  const purpose = compile(`circuit Noted {\n    purpose: research\n    pConst -> rbs_strong -> GFP -> term_B0015\n}\n`);
  const note = purpose.diagnostics.find(item => item.code === 'PURPOSE');
  assert.ok(note);
  assert.match(note.message, /not legal advice/);
  assert.equal(purpose.circuits[0].designPurpose, 'research');
});
