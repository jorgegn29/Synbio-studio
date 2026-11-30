const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/fold-studio-core.js');
const fold = require('../mcp-server/fold-service.js');

test('alanine mass is the residue mass plus water', () => {
  const mass = core.molecularWeight('A');
  assert.ok(Math.abs(mass - (71.0788 + 18.01528)) < 1e-6);
  const props = fold.proteinProperties({ sequence: 'ACDEFGHIK' });
  assert.equal(props.length, 9);
  assert.ok(props.isoelectricPoint > 0 && props.isoelectricPoint < 14);
});

test('included 1BRS assembly parses and analyzes without a network call', () => {
  const pdb = fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'fold-1brs-assembly.pdb'), 'utf8');
  assert.match(pdb, /^ATOM/m);
  const parsed = core.parsePdb(pdb);
  assert.ok(parsed.residues.length > 20);
  const chains = new Set(parsed.residues.map((residue) => residue.chain));
  assert.ok(chains.size >= 1);
  const report = fold.foldAnalyze({ pdb, label: '1BRS assembly' });
  assert.equal(report.ok, true);
  assert.equal(report.meta.source, 'local');
  assert.ok(report.geometry);
});
