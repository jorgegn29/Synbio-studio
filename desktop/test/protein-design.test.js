const test = require('node:test');
const assert = require('node:assert/strict');
const design = require('../src/panels/protein-design-core.js');

function atom(serial, name, resName, resSeq, x, y, z) {
  const atomName = name.length === 4 ? name : ` ${name}`.padEnd(4, ' ');
  return `ATOM  ${String(serial).padStart(5, ' ')} ${atomName} ${resName} A${String(resSeq).padStart(4, ' ')}    ${x.toFixed(3).padStart(8, ' ')}${y.toFixed(3).padStart(8, ' ')}${z.toFixed(3).padStart(8, ' ')}`;
}

function pdb() {
  const lines = [];
  let serial = 1;
  for (let i = 1; i <= 3; i += 1) {
    const z = (i - 1) * 3.8;
    lines.push(atom(serial++, 'N', 'ALA', i, 0, 0, z));
    lines.push(atom(serial++, 'CA', 'ALA', i, 1.5, 0, z));
    lines.push(atom(serial++, 'C', 'ALA', i, 2.2, 1.4, z));
    lines.push(atom(serial++, 'O', 'ALA', i, 1.6, 2.4, z));
  }
  lines.push('END');
  return lines.join('\n');
}

test('a design job fixes incomplete positions and builds the ProteinMPNN JSONL entry', () => {
  const job = design.createJob(pdb(), {
    chain: 'A', count: 2, temperature: 0.1, seed: 7, omit: 'c', fixed: [0],
  });
  assert.equal(job.chain.sequence, 'AAA');
  assert.equal(job.omit, 'C');
  assert.ok(job.fixed.has(0));
  assert.equal(job.entry.seq_chain_c0, 'AAA');
  assert.deepEqual(job.positions.template.c0, [1]);
  assert.throws(() => design.createJob(pdb(), {
    chain: 'A', count: 40, temperature: 0.1, seed: 7, omit: '', fixed: [],
  }), /1 y 32/);
});

test('ProteinMPNN FASTA is accepted only when fixed positions and omissions hold', () => {
  const job = design.createJob(pdb(), {
    chain: 'A', count: 1, temperature: 0.2, seed: 3, omit: 'P', fixed: [0],
  });
  const fasta = [
    '>template, score=1.0, global_score=1.1',
    'AAA',
    '>sample, score=0.5, global_score=0.6',
    'AGA',
  ].join('\n');
  const parsed = design.parseOutput(fasta, job);
  assert.equal(parsed.candidates.length, 1);
  assert.equal(parsed.candidates[0].sequence, 'AGA');
  assert.equal(parsed.candidates[0].score, 0.5);
  assert.deepEqual(design.differences('AAA', 'AGA', job.chain.residues), [
    { index: 1, from: 'A', to: 'G', label: '2' },
  ]);
  assert.throws(() => design.parseOutput(fasta.replace('AGA', 'APA'), job), /restricciones/);
});
