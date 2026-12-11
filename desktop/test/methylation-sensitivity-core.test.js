const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/methylation-sensitivity-core.js');

function src(lines) {
  return lines.join('\n');
}

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function design(lines) {
  return src(lines);
}

test('the sensitivity table cites a published source for every rule', () => {
  const names = core.RULES.map((rule) => rule.enzyme);
  ['XbaI', 'ClaI', 'BclI', 'MboI', 'DpnII', 'EcoRII', 'PspGI', 'DpnI', 'EcoRI', 'BamHI', 'HindIII', 'Sau3AI', 'BstNI'].forEach((name) => {
    assert.ok(names.includes(name), name);
  });
  core.RULES.forEach((rule) => {
    assert.equal(typeof rule.citation, 'string');
    assert.match(rule.citation, /NEB|REBASE|Thermo/);
    assert.ok(rule.effect === 'blocked' || rule.effect === 'requires' || rule.effect === 'insensitive');
  });
  assert.equal(core.RULES.find((rule) => rule.enzyme === 'BamHI').effect, 'insensitive');
  assert.equal(core.RULES.find((rule) => rule.enzyme === 'EcoRI').effect, 'insensitive');
  assert.equal(core.RULES.find((rule) => rule.enzyme === 'HindIII').effect, 'insensitive');
  assert.equal(core.RULES.find((rule) => rule.enzyme === 'DpnI').effect, 'requires');
  assert.equal(core.classifyHost('E_coli').kind, 'methylating');
  assert.equal(core.classifyHost('Escherichia coli K-12').dam, true);
  assert.equal(core.classifyHost('ecoli_k12').dcm, true);
  assert.equal(core.classifyHost('E. coli dam- dcm-').dam, false);
  assert.equal(core.classifyHost('E. coli dam- dcm-').dcm, false);
  assert.equal(core.classifyHost('S. cerevisiae').kind, 'non-methylating');
  assert.equal(core.classifyHost('yeast_s288c').kind, 'non-methylating');
});

test('an XbaI site overlapped by Dam GATC is blocked in E. coli', () => {
  const overlapped = core.evaluateSource(design([
    'circuit Cut {',
    '  host: "E_coli"',
    '  sequence insert = "AATCTAGATC"',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(overlapped), ['W-METH-BLOCKED']);
  const warning = overlapped.diagnostics[0];
  assert.equal(warning.severity, 'warning');
  assert.equal(warning.enzyme, 'XbaI');
  assert.equal(warning.position, 3);
  assert.equal(warning.motif, 'GATC');
  assert.equal(warning.line, 3);
  assert.match(warning.message, /XbaI/);
  assert.match(warning.message, /posición 3/);
  assert.match(warning.message, /TCTAGATC/);
  assert.match(warning.message, /Dam/);
  assert.match(warning.message, /dam-\/dcm-/);
  assert.match(warning.message, /NEB/);

  const otherEnd = core.evaluateSource(design([
    'circuit Cut {',
    '  organism: E_coli',
    '  sequence: "GATCTAGAAA"',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(otherEnd), ['W-METH-BLOCKED']);
  assert.equal(otherEnd.diagnostics[0].position, 3);
  assert.match(otherEnd.diagnostics[0].message, /GATCTAGA/);
});

test('the same XbaI site without a Dam overlap is silent', () => {
  const plain = core.evaluateSource(design([
    'circuit Cut {',
    '  host: "Escherichia coli K-12"',
    '  sequence insert = "AATCTAGAAA"',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.deepEqual(plain.diagnostics, []);
});

test('a Dcm site blocks EcoRII in E. coli and BstNI does not', () => {
  const blocked = core.evaluateSource(design([
    'circuit Cut {',
    '  host: ecoli_k12',
    '  sequence site = "AACCAGGT"',
    '  verify {',
    '    digest EcoRII',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(blocked), ['W-METH-BLOCKED']);
  assert.equal(blocked.diagnostics[0].enzyme, 'EcoRII');
  assert.equal(blocked.diagnostics[0].position, 3);
  assert.equal(blocked.diagnostics[0].motif, 'CCWGG');
  assert.match(blocked.diagnostics[0].message, /CCAGG/);
  assert.match(blocked.diagnostics[0].message, /Dcm/);
  assert.match(blocked.diagnostics[0].message, /BstNI/);
  assert.match(blocked.diagnostics[0].citation, /REBASE|Thermo/);

  const cctgg = core.evaluateSource(design([
    'circuit Cut {',
    '  codon_host: "E. coli"',
    '  sequence site = "GCCTGGAA"',
    '  verify {',
    '    digest PspGI',
    '  }',
    '}',
  ]));
  assert.equal(cctgg.diagnostics[0].code, 'W-METH-BLOCKED');
  assert.equal(cctgg.diagnostics[0].enzyme, 'PspGI');
  assert.match(cctgg.diagnostics[0].message, /CCTGG/);

  const open = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence site = "AACCAGGT"',
    '  verify {',
    '    digest BstNI',
    '  }',
    '}',
  ]));
  assert.deepEqual(open.diagnostics, []);
});

test('ClaI is blocked only on the published Dam overlaps', () => {
  function cla(dna) {
    return core.evaluateSource(design([
      'circuit Cut {',
      '  host: E_coli',
      '  sequence site = "' + dna + '"',
      '  verify {',
      '    digest ClaI',
      '  }',
      '}',
    ]));
  }
  assert.deepEqual(codes(cla('AAATCGATAA')), []);
  assert.equal(cla('AAATCGATC').diagnostics[0].code, 'W-METH-BLOCKED');
  assert.match(cla('AAATCGATC').diagnostics[0].message, /ATCGATC/);
  assert.equal(cla('GATCGATAA').diagnostics[0].code, 'W-METH-BLOCKED');
  assert.match(cla('GATCGATAA').diagnostics[0].message, /GATCGAT/);
});

test('BclI and MboI are blocked on every Dam site; Sau3AI and BamHI are not', () => {
  const bcl = core.evaluateSource(design([
    'circuit Cut {',
    '  host: BL21',
    '  sequence site = "TTGATCAA"',
    '  verify {',
    '    digest BclI',
    '  }',
    '}',
  ]));
  assert.equal(bcl.diagnostics.length, 1);
  assert.equal(bcl.diagnostics[0].enzyme, 'BclI');
  assert.equal(bcl.diagnostics[0].motif, 'GATC');
  assert.match(bcl.diagnostics[0].message, /dam-/);

  const mbo = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence site = "AAGATCAA"',
    '  verify {',
    '    digest MboI',
    '  }',
    '}',
  ]));
  assert.equal(mbo.diagnostics[0].code, 'W-METH-BLOCKED');
  assert.match(mbo.diagnostics[0].message, /Sau3AI/);

  const sau = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence site = "AAGATCAA"',
    '  verify {',
    '    digest Sau3AI',
    '  }',
    '}',
  ]));
  assert.deepEqual(sau.diagnostics, []);

  const bam = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence site = "AAGGATCCAA"',
    '  verify {',
    '    digest BamHI',
    '  }',
    '}',
  ]));
  assert.deepEqual(bam.diagnostics, []);

  const classic = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence site = "GAATTCNNAAGCTT"',
    '  verify {',
    '    digest EcoRI+HindIII',
    '  }',
    '}',
  ]));
  assert.deepEqual(classic.diagnostics, []);
});

test('DpnI warns only when the declared host does not methylate Dam', () => {
  const yeast = core.evaluateSource(design([
    'circuit Cut {',
    '  host: "S. cerevisiae"',
    '  sequence plasmid = "TTGATCAA"',
    '  verify {',
    '    digest DpnI',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(yeast), ['W-METH-DPNI']);
  assert.equal(yeast.diagnostics[0].severity, 'warning');
  assert.equal(yeast.diagnostics[0].enzyme, 'DpnI');
  assert.equal(yeast.diagnostics[0].position, 3);
  assert.equal(yeast.diagnostics[0].motif, 'GATC');
  assert.match(yeast.diagnostics[0].message, /S\. cerevisiae/);
  assert.match(yeast.diagnostics[0].message, /Sau3AI|dam\+/);
  assert.match(yeast.diagnostics[0].message, /NEB/);

  const coli = core.evaluateSource(design([
    'circuit Cut {',
    '  host: "E. coli"',
    '  sequence plasmid = "TTGATCAA"',
    '  verify {',
    '    digest DpnI',
    '  }',
    '}',
  ]));
  assert.deepEqual(coli.diagnostics, []);

  const stripped = core.evaluateSource(design([
    'circuit Cut {',
    '  host: "E. coli dam- dcm-"',
    '  sequence plasmid = "TTGATCAA"',
    '  verify {',
    '    digest DpnI',
    '  }',
    '}',
  ]));
  assert.deepEqual(codes(stripped), ['W-METH-DPNI']);
});

test('a yeast host does not emit Dam or Dcm blocking warnings', () => {
  const yeast = core.evaluateSource(design([
    'circuit Cut {',
    '  host: yeast_s288c',
    '  sequence insert = "AATCTAGATC"',
    '  sequence site = "AACCAGGT"',
    '  sequence box = "TTGATCAA"',
    '  verify {',
    '    digest XbaI+EcoRII+BclI',
    '  }',
    '}',
  ]));
  assert.equal(yeast.diagnostics.some((item) => item.code === 'W-METH-BLOCKED'), false);
  assert.equal(yeast.diagnostics.some((item) => item.severity === 'error'), false);
  assert.deepEqual(yeast.diagnostics, []);
});

test('an undeclared host emits one informational notice and no block warning', () => {
  const missing = core.evaluateSource(design([
    'circuit Cut {',
    '  sequence insert = "AATCTAGATC"',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.equal(missing.diagnostics.length, 1);
  assert.equal(missing.diagnostics[0].code, 'I-METH');
  assert.equal(missing.diagnostics[0].severity, 'info');
  assert.match(missing.diagnostics[0].message, /depende del huésped/);
  assert.equal(missing.diagnostics.some((item) => item.code === 'W-METH-BLOCKED'), false);
  assert.equal(missing.diagnostics.some((item) => item.code === 'W-METH-DPNI'), false);
});

test('comments do not activate the rule', () => {
  const commented = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  // sequence hidden = "TCTAGATC"',
    '  // verify { digest XbaI }',
    '  sequence plain = "AAAAAAA"',
    '  /*',
    '  sequence also = "AACCAGGT"',
    '  digest EcoRII',
    '  enzyme: ClaI',
    '  */',
    '}',
  ]));
  assert.deepEqual(commented.diagnostics, []);
});

test('with no named enzyme the same overlap is informational', () => {
  const info = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence insert = "AATCTAGATC"',
    '}',
  ]));
  assert.ok(info.diagnostics.length > 0);
  info.diagnostics.forEach((item) => {
    assert.equal(item.code, 'I-METH');
    assert.equal(item.severity, 'info');
    assert.equal(item.code === 'W-METH-BLOCKED', false);
  });
  assert.ok(info.diagnostics.some((item) => item.enzyme === 'XbaI' && item.position === 3));
  assert.match(info.diagnostics.find((item) => item.enzyme === 'XbaI').message, /informativo/);
});

test('sequence block, cds literal, and assembly part use the existing syntax', () => {
  const block = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence fragment {',
    '    type: "dna"',
    '    data: "AATCTAGATC"',
    '  }',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.equal(block.diagnostics[0].code, 'W-METH-BLOCKED');
  assert.equal(block.diagnostics[0].position, 3);

  const cds = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  cds orf = "AACCAGGT"',
    '  verify {',
    '    digest EcoRII',
    '  }',
    '}',
  ]));
  assert.equal(cds.diagnostics[0].enzyme, 'EcoRII');

  const part = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  assembly {',
    '    method: golden_gate',
    '    part bb backbone 1 AAAA TCTAGATC TTTT',
    '  }',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ]));
  assert.equal(part.diagnostics[0].code, 'W-METH-BLOCKED');
  assert.equal(part.diagnostics[0].position, 1);
  assert.match(part.diagnostics[0].message, /bb/);
});

test('a bench enzyme line and the default stock do not invent a BsaI block', () => {
  const bench = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence insert = "AATCTAGATC"',
    '  bench {',
    '    enzyme: XbaI 10',
    '  }',
    '}',
  ]));
  assert.ok(bench.diagnostics.some((item) => item.code === 'W-METH-BLOCKED' && item.enzyme === 'XbaI'));

  const stockOnly = core.evaluateSource(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence insert = "AAAA"',
    '}',
  ]));
  assert.ok(stockOnly.enzymes.some((item) => item.stock && item.name === 'BsaI'));
  assert.deepEqual(stockOnly.diagnostics, []);
});

test('empty and malformed inputs produce no diagnostics and do not throw', () => {
  [null, undefined, 3, '', '   ', '{{{', 'sequence =', 'host:', 'verify { digest NotAnEnzyme }', 'sequence s = "'].forEach((input) => {
    const result = core.evaluateSource(input);
    assert.ok(Array.isArray(result.diagnostics));
    assert.deepEqual(result.diagnostics, []);
  });
});

test('repository examples do not raise a false methylation error', () => {
  const files = [
    'examples/test-lsp-real.bio',
    'examples/DEMO-complete-circuit.bioscript',
    'examples/gui-repressilator/repressilator-canvas.bio',
    'examples/crispr-biosafety/designs/egfp-guide.bio',
  ];
  files.forEach((rel) => {
    const text = fs.readFileSync(path.join(__dirname, '../../', rel), 'utf8');
    const result = core.evaluateSource(text);
    result.diagnostics.forEach((item) => {
      assert.notEqual(item.severity, 'error', rel);
      assert.notEqual(item.code, 'W-METH-BLOCKED', rel);
      assert.notEqual(item.code, 'W-METH-DPNI', rel);
    });
  });

  const quiet = [
    'examples/test-lsp-real.bio',
    'examples/DEMO-complete-circuit.bioscript',
    'examples/gui-repressilator/repressilator-canvas.bio',
  ];
  quiet.forEach((rel) => {
    const text = fs.readFileSync(path.join(__dirname, '../../', rel), 'utf8');
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
  });

  const guide = fs.readFileSync(path.join(__dirname, '../../examples/crispr-biosafety/designs/egfp-guide.bio'), 'utf8');
  const guideReport = core.evaluateSource(guide);
  assert.ok(guideReport.diagnostics.length > 0);
  guideReport.diagnostics.forEach((item) => {
    assert.equal(item.code, 'I-METH');
    assert.equal(item.severity, 'info');
    assert.match(item.message, /CCWGG|CCTGG|Dcm/);
    assert.match(item.citation, /NEB|Thermo/);
  });
  assert.ok(guideReport.diagnostics.some((item) => item.enzyme === 'EcoRII'));
});

test('diagnostics rule 17 publishes MethylSens markers', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const markers = diag.runDiagnostics(design([
    'circuit Cut {',
    '  host: E_coli',
    '  sequence insert = "AATCTAGATC"',
    '  verify {',
    '    digest XbaI',
    '  }',
    '}',
  ])).filter((item) => item.source === 'MethylSens');
  assert.equal(markers.length, 1);
  assert.equal(markers[0].code, 'W-METH-BLOCKED');
  assert.equal(markers[0].severity, 'warning');
  assert.equal(markers[0].startLine, 3);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'MethylSens'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/methylation-sensitivity-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);
});
