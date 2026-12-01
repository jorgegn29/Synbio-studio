const test = require('node:test');
const assert = require('node:assert/strict');
const host = require('../src/panels/host-circuit-core.js');

test('E. coli is bacterial and a circuit without an RBS is flagged', () => {
  const org = { name: 'E. coli K-12', category: 'bacteria' };
  const profile = host.profile(org);
  assert.equal(profile.family, 'bacteria');
  assert.equal(profile.translation, 'bacterial');
  const report = host.audit('promoter: BBa_J23100\ngene: gfp\n', org);
  assert.ok(report.missing > 0);
  assert.ok(report.findings.some((finding) => /RBS|traducción/i.test(finding.title)));
});

test('a bacterial RBS inside a mammalian chassis is a conflict', () => {
  const report = host.audit('promoter: CMV\nrbs: BBa_B0034\ngene: gfp\n', { name: 'HEK293', category: 'mammalian' });
  assert.equal(report.profile.family, 'mammalian');
  assert.ok(report.conflicts > 0);
});
