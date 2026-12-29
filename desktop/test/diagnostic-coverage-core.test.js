'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/diagnostic-coverage-core.js');

const CDS = 'ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA';

function executedIds(report) {
  return report.inventory.filter((row) => row.status === core.EXECUTED).map((row) => row.source).sort();
}

function row(report, source) {
  return report.inventory.find((item) => item.source === source);
}

test('empty design is low coverage, warns, and names declarations', () => {
  const report = core.evaluate('');
  assert.ok(report.applicable > 0);
  assert.ok(report.index < core.INDEX_MIN);
  assert.equal(report.warn, true);
  assert.match(report.warning, /W-COV/);
  assert.match(report.summary, /Sin problemas en las \d+ comprobaciones ejecutadas; \d+ calladas\./);
  assert.ok(report.declarations.length > 0);
  report.declarations.forEach((item) => {
    assert.equal(typeof item.field, 'string');
    assert.equal(typeof item.literal, 'string');
    assert.equal(typeof item.where, 'string');
    assert.ok(item.literal.includes(item.field) || item.field === 'sequence' || item.field === 'synbio.lock');
    assert.ok(Array.isArray(item.unlocks));
    assert.ok(item.unlocks.length > 0);
  });
  assert.equal(report.inventory.some((item) => item.status === core.MISSING && item.missingField), true);
});

test('yeast design marks bacterial rules not applicable and does not charge them', () => {
  const report = core.evaluate([
    'circuit Yeast {',
    '  organism: S_cerevisiae',
    '  promoter: pGAL1',
    '  gene: ADE2',
    '}',
  ].join('\n'));
  ['Sigma70', 'TermGeom', 'MethylSens', 'RbsSpacing'].forEach((source) => {
    const item = row(report, source);
    assert.equal(item.status, core.NOT_HOST);
    assert.equal(item.risk, 0);
    assert.match(item.reason, /S_cerevisiae/);
    assert.match(item.reason, /levadura/);
  });
  const charged = report.inventory.filter((item) => item.source === 'Sigma70' || item.source === 'TermGeom' || item.source === 'MethylSens' || item.source === 'RbsSpacing');
  assert.equal(charged.every((item) => item.status === core.NOT_HOST), true);
  assert.equal(report.applicable, report.inventory.length - charged.length);
  assert.equal(report.notApplicable, charged.length);
  const riskWithout = report.inventory
    .filter((item) => !charged.some((skip) => skip.source === item.source))
    .reduce((sum, item) => sum + item.risk, 0);
  assert.equal(report.risk, riskWithout);
});

test('a declared field raises coverage exactly for the rules it promises', () => {
  const source = [
    'circuit Gap {',
    '  organism: E_coli',
    '  promoter: pTet',
    '  gene: gfp',
    '  sequence gfp = "' + CDS + '"',
    '  enzyme: EcoRI',
    '}',
  ].join('\n');
  const report = core.evaluate(source);
  const pick = report.declarations.find((item) => item.unlocks.length);
  assert.ok(pick);
  const next = core.evaluate(core.insertDeclaration(source, pick));
  const before = new Set(executedIds(report));
  const gained = executedIds(next).filter((id) => !before.has(id)).sort();
  assert.deepEqual(gained, pick.unlocks.slice().sort());
  assert.equal(next.executed, report.executed + pick.unlocks.length);
  assert.ok(next.index > report.index);
});

test('a complete declared design stays under the warning and covers every applicable rule', () => {
  const source = [
    'circuit Complete {',
    '  organism: E_coli',
    '  origin_organism: B_subtilis',
    '  inducer: IPTG',
    '  strain: BL21',
    '  copy_number: 20',
    '  promoter: pTet',
    '  rbs: B0034',
    '  gene: gfp',
    '  terminator: B0015',
    '  sequence gfp = "' + CDS + '"',
    '  overlap: "ATGCATGCATGCATGCATGCATGC"',
    '  origin: pUC',
    '  marker: AmpR',
    '  promoter pTet {',
    '    sequence: "TTGACATTTTATATTTTTACATATAAT"',
    '  }',
    '  terminator tCov {',
    '    sequence: "AAAAACCCCCGGGGGTTTTTT"',
    '  }',
    '  rbs rCov {',
    '    sequence: "GAGGTAAAAAATG"',
    '  }',
    '  assembly { enzyme: EcoRI }',
    '  synthesis { sequence: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAATAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTGGCTGAGCGCCCCCTCAGTCTCGTAGAAGACACCGCGTCTG" }',
    '  doe { }',
    '  evo { }',
    '  library { scheme: NNK }',
    '  readout { reporter: sfGFP }',
    '  passport gfp { host: E_coli }',
    '  bench { }',
    '  reagents { }',
    '  protocol { }',
    '  golden_gate { junction entry: TGCC }',
    '  sgrna gCov { spacer: "GGGCGAGGAGCTGTTCACCG" }',
    '  fusion fCov { domain: aa:MKTLLL linker: aa:GGGGS }',
    '  pcr pCov { forward: "ATGGTGAGCAAGGGCGAGGA" }',
    '  mutagenesis mCov { site: "NDT" }',
    '  homology hCov { left: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAA" right: "TAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTG" }',
    '  secretion sCov { peptide: "MKKLLLLLLLLAAAQA" pathway: sec }',
    '  digest dCov { enzymes: EcoRI, BamHI insert: "GAATTCAAAACCCCTTTTGGGGAAAACCCCGGATCC" flanking: included }',
    '  mrna mCov { promoter: T7 sequence: "GGGCUAGCGUUUAAACUUAAGCUUGCCACCAUGGCUAAACCCUUUGGGAAAUAGGCUAGCUAGCUAGCUAGCUAGCUAGAATTC" polya: 110 linearization: EcoRI }',
    '  disulfide dCov { protein: "ACADCEFGHIKLMNPQRSTVWY" host: SHuffle T7 Express compartment: cytoplasm }',
    '  cleavage cCov { protease: TEV site: ENLYFQ cargo: "GSSHHHHHH" spacer: GGGGS host: E. coli }',
    '  aav aCov { payload_bp: 3200 backbone_bp: 5200 cloning_strain: Stbl3 cloning_temp: 30 elements: ITR, CMV, GFP }',
    '  tx_tl txCov { system: myTXTL template: circular promoter: J23100 terminator: B0015 temp: 29 }',
    '  intein iCov { intein: Mxe GyrA mode: c_cleavage c_extein: CFN inducer: DTT }',
    '  transcript_fidelity tCov { host: HEK293 sequence: "ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA" }',
    '  glycosylation gCov { host: HEK293 sequence: "MKTAYIAKQRQISFVKSHFSRQ" }',
    '  toehold_switch tCov { switch: "GGGAAACCCUUUAACCUUGGCCAACCUUGGAGGAGGAUGCCAAGGUUGG" toehold: 12 }',
    '  integrase rCov { enzyme: Bxb1 operation: integration attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT attP: GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAACC }',
    '  hammerhead hCov { sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC" cleavage: GUC }',
    '  pegrna pCov { spacer: "GGCCCAGACTGAGCACGTGA" pbs: "CGTGCTCAGTCTG" rtt: "ACGTACATCA" target: "GGCCCAGACTGAGCACGTGATGGACGTACGTA" edit: "TGT" }',
    '  cbe beCov { editor: BE4max spacer: "TTTATTCGTGGATTTATTTA" position: 7 cas: SpCas9 pam: NGG }',
    '  riboswitch rCov { type: "theophylline" mechanism: "translational_ON" kd: 0.1 dynamic_range: 20 }',
    '  genetic_code_expansion gceCov { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG ncaa: pAzF orthogonal_pair: "Mj-TyrRS/tRNA" host: E_coli rf1_deleted: true }',
    '  quorum_sensing qCov { synthase: LuxI receptor: LuxR signal: 3-oxo-C6-HSL promoter: pLux host: E_coli }',
    '  synbio.lock',
    '}',
  ].join('\n');
  const report = core.evaluate(source);
  const quiet = report.inventory.filter((item) => item.status !== core.EXECUTED);
  assert.deepEqual(quiet, []);
  assert.equal(report.executed, report.applicable);
  assert.equal(report.index, 1);
  assert.equal(report.warn, false);
  assert.equal(report.warning, '');
  assert.match(report.info, /I-COV/);
  assert.doesNotMatch(report.info, /W-COV/);
});

test('the coverage seal is deterministic', () => {
  const source = 'circuit Seal {\n  organism: E_coli\n  promoter: pTet\n}\n';
  const first = core.evaluate(source);
  const second = core.evaluate(source);
  assert.equal(first.seal, second.seal);
  assert.equal(first.seal, core.evaluate(source, { suggest: false }).seal);
  assert.equal(core.seal(first), first.seal);
  assert.match(first.seal, /^coverage@1:/);
  assert.equal(first.seal, core.seal(core.evaluate(source)));
});

test('missing or odd input degrades to a report', () => {
  [null, undefined, 0, 4.2, {}, [], true].forEach((input) => {
    const box = Object.freeze({ nested: Object.freeze({ lock: 'synbio.lock' }) });
    const report = input === null ? core.evaluate(input) : core.evaluate(input);
    assert.equal(typeof report.index, 'number');
    assert.ok(report.inventory.length >= 20);
    assert.equal(Number.isFinite(report.index), true);
    assert.doesNotThrow(() => core.evaluate(box));
    assert.deepEqual(box, { nested: { lock: 'synbio.lock' } });
  });
});

test('a synthesis catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nsynthesis { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nsynthesis { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'SynthesisFeasibility');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a homology catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nhomology { left: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nhdr { right: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'HomologyArm');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a signal-peptide catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nsecretion { peptide: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nsignal { peptide: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'SignalPeptide');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a restriction-digest catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ndigest { enzymes: EcoRI insert: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nrestriction { enzymes: BamHI fragment: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'RestrictionDigest');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('reporter-optics coverage matches the engine for a declared panel and stays missing for a single GFP', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const panel = 'optics { reporters: mTagBFP2, mCherry }';
  const overlap = 'optics { reporters: sfGFP, mVenus }';
  const single = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// optics { reporters: sfGFP, mVenus }\n';

  assert.equal(diag.runDiagnostics(panel).some((item) => item.source === 'ReporterOptics'), false);
  assert.equal(row(core.evaluate(panel), 'ReporterOptics').status, core.EXECUTED);
  assert.equal(row(core.evaluate(panel), 'ReporterOptics').rule, 39);

  assert.equal(diag.runDiagnostics(overlap).some((item) => item.code === 'E-OPT-SPECTRAL-OVERLAP'), true);
  assert.equal(row(core.evaluate(overlap), 'ReporterOptics').status, core.EXECUTED);

  [single, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ReporterOptics'), [], text);
    assert.equal(row(core.evaluate(text), 'ReporterOptics').status, core.MISSING, text);
  });
});

test('disulfide-redox coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'disulfide { protein: "ACADCEFGHIKLMNPQRSTVWY" host: SHuffle T7 Express compartment: cytoplasm }';
  const reducing = 'disulfide { protein: "ACADCEFGHIKLMNPQRSTVWY" host: "E. coli BL21(DE3) pLysS" }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// disulfide { protein: "ACADCEFGHIKLMNPQRSTVWY" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-SS'), true);
  assert.equal(row(core.evaluate(block), 'DisulfideRedox').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'DisulfideRedox').rule, 40);

  assert.equal(diag.runDiagnostics(reducing).some((item) => item.code === 'W-SS-REDUCING'), true);
  assert.equal(row(core.evaluate(reducing), 'DisulfideRedox').status, core.EXECUTED);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'DisulfideRedox'), [], text);
    assert.equal(row(core.evaluate(text), 'DisulfideRedox').status, core.MISSING, text);
  });
});

test('n-degron coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'cleavage { protease: TEV site: ENLYFQ cargo: "GSSHHHHHH" spacer: GGGGS host: E. coli }';
  const unstable = 'cleavage { protease: TEV cargo: "FSSHHHHHH" spacer: GGGGS host: "E. coli BL21(DE3) pLysS" }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// cleavage { protease: TEV cargo: "GSSHHHHHH" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-NDEG'), true);
  assert.equal(row(core.evaluate(block), 'NDegron').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'NDegron').rule, 41);

  assert.equal(diag.runDiagnostics(unstable).some((item) => item.code === 'W-NDEG-UNSTABLE'), true);
  assert.equal(row(core.evaluate(unstable), 'NDegron').status, core.EXECUTED);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NDegron'), [], text);
    assert.equal(row(core.evaluate(text), 'NDegron').status, core.MISSING, text);
  });
});

test('viral-pack coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'aav { payload_bp: 3200 backbone_bp: 5200 cloning_strain: Stbl3 cloning_temp: 30 elements: ITR, CMV, GFP }';
  const over = 'aav { payload_bp: 5100 }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// aav { payload_bp: 3200 }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-VIR'), true);
  assert.equal(row(core.evaluate(block), 'ViralPack').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'ViralPack').rule, 42);

  assert.equal(diag.runDiagnostics(over).some((item) => item.code === 'E-VIR-HARD-LIMIT'), true);
  assert.equal(row(core.evaluate(over), 'ViralPack').status, core.EXECUTED);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ViralPack'), [], text);
    assert.equal(row(core.evaluate(text), 'ViralPack').status, core.MISSING, text);
  });
});

test('an n-degron catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ncleavage { cargo: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nndegron { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'NDegron');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a viral-pack catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\naav { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nlentivirus { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'ViralPack');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('cell-free TX-TL coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'tx_tl { system: myTXTL template: circular promoter: J23100 terminator: B0015 temp: 29 }';
  const linear = 'tx_tl { template: linear }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// tx_tl { template: linear }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-TXTL'), true);
  assert.equal(row(core.evaluate(block), 'CellFreeTxTl').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'CellFreeTxTl').rule, 43);

  assert.equal(diag.runDiagnostics(linear).some((item) => item.code === 'W-TXTL-RECBCD'), true);
  assert.equal(row(core.evaluate(linear), 'CellFreeTxTl').status, core.EXECUTED);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'CellFreeTxTl'), [], text);
    assert.equal(row(core.evaluate(text), 'CellFreeTxTl').status, core.MISSING, text);
  });
});

test('a cell-free TX-TL catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ntx_tl { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ntxtl { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'CellFreeTxTl');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('intein-splicing coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'intein { intein: Mxe GyrA mode: c_cleavage c_extein: CFN inducer: DTT }';
  const junction = 'intein { intein: Npu DnaE plus1: P }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// intein { intein: Mxe GyrA }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-INT'), true);
  assert.equal(row(core.evaluate(block), 'InteinSplicing').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'InteinSplicing').rule, 44);

  assert.equal(diag.runDiagnostics(junction).some((item) => item.code === 'W-INT-JUNCTION'), true);
  assert.equal(row(core.evaluate(junction), 'InteinSplicing').status, core.EXECUTED);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'InteinSplicing'), [], text);
    assert.equal(row(core.evaluate(text), 'InteinSplicing').status, core.MISSING, text);
  });
});

test('transcript-fidelity coverage matches the engine for a declared block, stays missing without eukaryotic context, and is not applicable to E. coli', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'transcript_fidelity { host: HEK293 sequence: "ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA" }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'cds: "ATGGCCGCCGCCGCCGCCGCCGCCGCCTAA"\nhost: HEK293\n';
  const ecoli = 'circuit Quiet {\n  organism: E_coli\n  promoter: pLac\n  gene: GFP\n}\n';
  const commented = '// transcript_fidelity { host: HEK293 sequence: "ATGGCCGCCTAA" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-RNA'), true);
  assert.equal(row(core.evaluate(block), 'TranscriptFidelity').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'TranscriptFidelity').rule, 45);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'TranscriptFidelity'), [], text);
    assert.equal(row(core.evaluate(text), 'TranscriptFidelity').status, core.MISSING, text);
  });

  assert.deepEqual(diag.runDiagnostics(ecoli).filter((item) => item.source === 'TranscriptFidelity'), []);
  assert.equal(row(core.evaluate(ecoli), 'TranscriptFidelity').status, core.NOT_HOST);
});

test('n-glycan-sequon coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'glycosylation { host: HEK293 sequence: "MKTAYIAKQRQISFVKSHFSRQ" }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'cds: "ATGAAAAACGCGACCTAA"\nprotein: "MKNATGGG"\n';
  const commented = '// glycosylation { sequence: "MKNATGGG" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-NGLY'), true);
  assert.equal(row(core.evaluate(block), 'NGlycanSequon').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'NGlycanSequon').rule, 46);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'NGlycanSequon'), [], text);
    assert.equal(row(core.evaluate(text), 'NGlycanSequon').status, core.MISSING, text);
  });
});

test('toehold-switch coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'toehold_switch { switch: "GGGAAACCCUUUAACCUUGGCCAACCUUGGAGGAGGAUGCCAAGGUUGG" toehold: 12 }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'riboswitch { sequence: "GGGAAACCCUUUAGGAGGAUGCCC" }\nrbs { sequence: "AGGAGGAUG" }\n';
  const commented = '// toehold_switch { switch: "GGGAAACCCUUUAGGAGGAUGCCC" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-TOE'), true);
  assert.equal(row(core.evaluate(block), 'ToeholdSwitch').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'ToeholdSwitch').rule, 47);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'ToeholdSwitch'), [], text);
    assert.equal(row(core.evaluate(text), 'ToeholdSwitch').status, core.MISSING, text);
  });
});

test('a toehold-switch catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ntoehold { switch: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ntoehold_switch { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'ToeholdSwitch');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('recombinase-circuit coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'integrase { enzyme: Bxb1 operation: integration attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT attP: GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAACC }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'sequence: "GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT"\n';
  const commented = '// recombinase { enzyme: Bxb1 attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-REC'), true);
  assert.equal(row(core.evaluate(block), 'RecombinaseCircuit').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'RecombinaseCircuit').rule, 48);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RecombinaseCircuit'), [], text);
    assert.equal(row(core.evaluate(text), 'RecombinaseCircuit').status, core.MISSING, text);
  });
});

test('hammerhead-ribozyme coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'hammerhead { sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC" cleavage: GUC }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'ribozyme { sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC" }\n';
  const commented = '// hammerhead { sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-HHR'), true);
  assert.equal(row(core.evaluate(block), 'HammerheadRibozyme').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'HammerheadRibozyme').rule, 49);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'HammerheadRibozyme'), [], text);
    assert.equal(row(core.evaluate(text), 'HammerheadRibozyme').status, core.MISSING, text);
  });
});

test('prime-editing pegRNA coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'pegrna { spacer: "GGCCCAGACTGAGCACGTGA" pbs: "CGTGCTCAGTCTG" rtt: "ACGTACATCA" target: "GGCCCAGACTGAGCACGTGATGGACGTACGTA" edit: "TGT" }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'sgrna { spacer: "GGCCCAGACTGAGCACGTGA" }\n';
  const commented = '// pegrna { pbs: "CGTGCTCAGTCTG" rtt: "ACGTACATCA" }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-PEG'), true);
  assert.equal(row(core.evaluate(block), 'PrimeEditingPegRna').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'PrimeEditingPegRna').rule, 50);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'PrimeEditingPegRna'), [], text);
    assert.equal(row(core.evaluate(text), 'PrimeEditingPegRna').status, core.MISSING, text);
  });
});

test('base-editor window coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'cbe { editor: BE4max spacer: "TTTATTCGTGGATTTATTTA" position: 7 cas: SpCas9 pam: NGG }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'sgrna { spacer: "TTTATTCGTGGATTTATTTA" }\n';
  const commented = '// cbe { editor: BE4max spacer: "TTTATTCGTGGATTTATTTA" position: 7 }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-BE'), true);
  assert.equal(row(core.evaluate(block), 'BaseEditorWindow').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'BaseEditorWindow').rule, 51);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'BaseEditorWindow'), [], text);
    assert.equal(row(core.evaluate(text), 'BaseEditorWindow').status, core.MISSING, text);
  });
});

test('riboswitch audit coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'riboswitch { type: "theophylline" mechanism: "translational_ON" kd: 0.1 dynamic_range: 20 }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const generic = 'let sensor: Riboswitch = sense("HER2")\n';
  const commented = '// riboswitch { type: "theophylline" kd: 0.1 }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-RS'), true);
  assert.equal(row(core.evaluate(block), 'RiboswitchAudit').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'RiboswitchAudit').rule, 52);

  [silent, generic, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RiboswitchAudit'), [], text);
    assert.equal(row(core.evaluate(text), 'RiboswitchAudit').status, core.MISSING, text);
  });
});

test('genetic code expansion coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'genetic_code_expansion { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG ncaa: pAzF orthogonal_pair: "Mj-TyrRS/tRNA" host: E_coli rf1_deleted: true }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const alias = 'gce { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG }\n';
  const commented = '// genetic_code_expansion { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-GCE'), true);
  assert.equal(row(core.evaluate(block), 'GeneticCodeExpansion').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'GeneticCodeExpansion').rule, 53);

  [silent, alias, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'GeneticCodeExpansion'), [], text);
    assert.equal(row(core.evaluate(text), 'GeneticCodeExpansion').status, core.MISSING, text);
  });
});

test('quorum sensing coverage matches the engine for a declared block and stays missing without one', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const block = 'quorum_sensing { synthase: LuxI receptor: LuxR signal: 3-oxo-C6-HSL promoter: pLux host: E_coli }';
  const silent = 'circuit Quiet {\n  gene: GFP\n}\n';
  const commented = '// quorum_sensing { synthase: LuxI receptor: LuxR }\n';

  assert.equal(diag.runDiagnostics(block).some((item) => item.code === 'I-QS'), true);
  assert.equal(row(core.evaluate(block), 'QuorumSensing').status, core.EXECUTED);
  assert.equal(row(core.evaluate(block), 'QuorumSensing').rule, 54);

  [silent, commented, ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'QuorumSensing'), [], text);
    assert.equal(row(core.evaluate(text), 'QuorumSensing').status, core.MISSING, text);
  });
});

test('a genetic-code-expansion catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ngenetic_code_expansion { cds: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\ngenetic_code_expansion { cds: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'GeneticCodeExpansion');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a riboswitch catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nriboswitch { aptamer: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nriboswitch { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'RiboswitchAudit');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a base-editor catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ncbe { spacer: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nabe { spacer: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'BaseEditorWindow');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a prime-editing pegRNA catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\npegrna { pbs: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nprime_edit { rtt: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'PrimeEditingPegRna');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a hammerhead-ribozyme catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nhammerhead { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nhhr { rna: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'HammerheadRibozyme');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a recombinase-circuit catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nintegrase { attB: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nlanding_pad { attP: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'RecombinaseCircuit');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('an n-glycan-sequon catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nglycosylation { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nn_glycan { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'NGlycanSequon');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('an intein-splicing catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nintein { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nsplit_intein { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'InteinSplicing');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('a disulfide-redox catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\ndisulfide { protein: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nredox { sequence: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'DisulfideRedox');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('an ivt-mrna catalog reference that resolves to spaces or separators is not EJECUTADA', () => {
  const emptyRef = 'sequence empty_ref = "   "\nmrna { sequence: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nivt { transcript: sep_ref }\n';
  [emptyRef, sepRef].forEach((text) => {
    const item = row(core.evaluate(text), 'IvtMrna');
    assert.notEqual(item.status, core.EXECUTED, text);
    assert.equal(item.status, core.MISSING, text);
  });
});

test('ivt-mrna coverage matches the engine for same-line fields, quoted decoys and a leading separator', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const seq = 'GGGCUAGCGUUUAAACUUAAGCUUGCCACCAUGGCUAAACCCUUUGGGAAAUAGGCUAGCUAGCUAGCUAGCUAGCUAGAATTC';
  const sameLine = 'mrna { host: "HEK293T" promoter: T7 sequence: "' + seq + '" polya: 110 linearization: EcoRI }';
  const decoy = 'mrna { host: "x; sequence: AAAA" }';
  const leading = 'mrna { promoter: T7 sequence: + ' + seq + ' polya: 110 linearization: EcoRI }';

  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'IvtMrna'), true);
  assert.equal(row(core.evaluate(sameLine), 'IvtMrna').status, core.EXECUTED);

  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'IvtMrna'), []);
  assert.notEqual(row(core.evaluate(decoy), 'IvtMrna').status, core.EXECUTED);
  assert.equal(row(core.evaluate(decoy), 'IvtMrna').status, core.MISSING);

  const engineLeading = diag.runDiagnostics(leading).some((item) => item.source === 'IvtMrna');
  assert.equal(engineLeading, true);
  assert.equal(row(core.evaluate(leading), 'IvtMrna').status, core.EXECUTED);
});

test('restriction-digest coverage matches the engine for same-line fields, quoted decoys and a leading separator', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const insert = 'GAATTCAAAACCCCTTTTGGGGAAAACCCCGGATCC';
  const sameLine = 'digest { host: "E. coli" enzymes: EcoRI, BamHI insert: "' + insert + '" flanking: included }';
  const decoy = 'digest { host: "x; enzymes: EcoRI insert: AAAA" }';
  const leading = 'digest { enzymes: EcoRI, BamHI insert: + ' + insert + ' flanking: included }';

  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'RestrictionDigest'), true);
  assert.equal(row(core.evaluate(sameLine), 'RestrictionDigest').status, core.EXECUTED);

  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'RestrictionDigest'), []);
  assert.notEqual(row(core.evaluate(decoy), 'RestrictionDigest').status, core.EXECUTED);
  assert.equal(row(core.evaluate(decoy), 'RestrictionDigest').status, core.MISSING);

  const engineLeading = diag.runDiagnostics(leading).some((item) => item.source === 'RestrictionDigest');
  assert.equal(engineLeading, true);
  assert.equal(row(core.evaluate(leading), 'RestrictionDigest').status, core.EXECUTED);
});

test('signal-peptide coverage matches the engine for same-line fields, quoted decoys and a leading separator', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const peptide = 'MKKLLLLLLLLAAAQA';
  const sameLine = 'secretion { host: "E. coli" peptide: "' + peptide + '" }';
  const decoy = 'secretion { host: "x; peptide: AAAA" }';
  const leading = 'secretion { peptide: + ' + peptide + ' }';

  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'SignalPeptide'), true);
  assert.equal(row(core.evaluate(sameLine), 'SignalPeptide').status, core.EXECUTED);

  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'SignalPeptide'), []);
  assert.notEqual(row(core.evaluate(decoy), 'SignalPeptide').status, core.EXECUTED);
  assert.equal(row(core.evaluate(decoy), 'SignalPeptide').status, core.MISSING);

  const engineLeading = diag.runDiagnostics(leading).some((item) => item.source === 'SignalPeptide');
  assert.equal(engineLeading, true);
  assert.equal(row(core.evaluate(leading), 'SignalPeptide').status, core.EXECUTED);
});

test('homology coverage matches the engine for same-line fields, quoted decoys and a leading separator', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const arm = 'AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAA';
  const sameLine = 'homology { host: "E. coli" left: "' + arm + '" }';
  const decoy = 'homology { host: "x; left: AAAA" }';
  const leading = 'homology { left: + ' + arm + ' }';

  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'HomologyArm'), true);
  assert.equal(row(core.evaluate(sameLine), 'HomologyArm').status, core.EXECUTED);

  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'HomologyArm'), []);
  assert.notEqual(row(core.evaluate(decoy), 'HomologyArm').status, core.EXECUTED);
  assert.equal(row(core.evaluate(decoy), 'HomologyArm').status, core.MISSING);

  const engineLeading = diag.runDiagnostics(leading).some((item) => item.source === 'HomologyArm');
  assert.equal(engineLeading, true);
  assert.equal(row(core.evaluate(leading), 'HomologyArm').status, core.EXECUTED);
});

test('the module does not fetch, does not mark examples or parts, and does not write a lock', () => {
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/diagnostic-coverage-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.equal(/writeFile|appendFile|createWriteStream|fs\./.test(file), false);
});

test('diagnostics rule emits W-COV and I-COV without replacing other sources', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const empty = 'circuit Empty {\n  gene: gfp\n}\n';
  const markers = diag.runDiagnostics(empty);
  assert.equal(markers.some((item) => item.source === 'DiagCoverage' && item.code === 'W-COV'), true);
  assert.equal(markers.some((item) => item.source === 'DiagCoverage' && item.code === 'I-COV'), true);
  const covered = [
    'circuit Complete {',
    '  organism: E_coli',
    '  origin_organism: B_subtilis',
    '  inducer: IPTG',
    '  copy_number: 20',
    '  promoter: pTet',
    '  rbs: B0034',
    '  gene: gfp',
    '  terminator: B0015',
    '  sequence gfp = "' + CDS + '"',
    '  overlap: "ATGCATGCATGCATGCATGCATGC"',
    '  origin: pUC',
    '  marker: AmpR',
    '  promoter pTet { sequence: "TTGACATTTTATATTTTTACATATAAT" }',
    '  terminator tCov { sequence: "AAAAACCCCCGGGGGTTTTTT" }',
    '  rbs rCov { sequence: "GAGGTAAAAAATG" }',
    '  assembly { enzyme: EcoRI }',
    '  synthesis { sequence: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAATAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTGGCTGAGCGCCCCCTCAGTCTCGTAGAAGACACCGCGTCTG" }',
    '  doe { }',
    '  evo { }',
    '  library { scheme: NNK }',
    '  readout { reporter: sfGFP }',
    '  passport gfp { host: E_coli }',
    '  bench { }',
    '  reagents { }',
    '  protocol { }',
    '  golden_gate { junction entry: TGCC }',
    '  sgrna gCov { spacer: "GGGCGAGGAGCTGTTCACCG" }',
    '  fusion fCov { domain: aa:MKTLLL linker: aa:GGGGS }',
    '  pcr pCov { forward: "ATGGTGAGCAAGGGCGAGGA" }',
    '  mutagenesis mCov { site: "NDT" }',
    '  homology hCov { left: "AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAA" right: "TAGGAACGCATATACCGGTAATTCTATGATTTACGGGTTG" }',
    '  secretion sCov { peptide: "MKKLLLLLLLLAAAQA" pathway: sec }',
    '  glycosylation gCov { host: HEK293 sequence: "MKTAYIAKQRQISFVKSHFSRQ" }',
    '  toehold_switch tCov { switch: "GGGAAACCCUUUAACCUUGGCCAACCUUGGAGGAGGAUGCCAAGGUUGG" toehold: 12 }',
    '  integrase rCov { enzyme: Bxb1 operation: integration attB: GGCTTGTCGACGACGGCGGTCTCCGTCGTCAGGATCAT attP: GGTTTGTCTGGTCAACCACCGCGGTCTCAGTGGTGTACGGTACAAACC }',
    '  hammerhead hCov { sequence: "GGCGAAACCACUGAUGAGUCCGUGAGGACGAAACGAGUAAGCUCGUCUGACUGCAAGAAGC" cleavage: GUC }',
    '  pegrna pCov { spacer: "GGCCCAGACTGAGCACGTGA" pbs: "CGTGCTCAGTCTG" rtt: "ACGTACATCA" target: "GGCCCAGACTGAGCACGTGATGGACGTACGTA" edit: "TGT" }',
    '  cbe beCov { editor: BE4max spacer: "TTTATTCGTGGATTTATTTA" position: 7 cas: SpCas9 pam: NGG }',
    '  riboswitch rCov { type: "theophylline" mechanism: "translational_ON" kd: 0.1 dynamic_range: 20 }',
    '  genetic_code_expansion gceCov { cds: "ATGAAATAGGCCTAA" reassigned_codon: TAG ncaa: pAzF orthogonal_pair: "Mj-TyrRS/tRNA" host: E_coli rf1_deleted: true }',
    '  quorum_sensing qCov { synthase: LuxI receptor: LuxR signal: 3-oxo-C6-HSL promoter: pLux host: E_coli }',
    '  synbio.lock',
    '}',
  ].join('\n');
  const full = diag.runDiagnostics(covered);
  assert.equal(full.some((item) => item.code === 'W-COV'), false);
  assert.equal(full.some((item) => item.source === 'DiagCoverage' && item.code === 'I-COV'), true);
  assert.equal(full.some((item) => item.source === 'CompatDiag' || item.source === 'SynthDiag' || item.source === 'SizeDiag'), true);
});

test('DBTL trailer and lock signature take the seal only when the caller passes it', () => {
  const dbtl = require('../src/panels/dbtl-git-core.js');
  const repro = require('../src/panels/repro-lockfile-core.js');
  const report = core.evaluate('circuit Seal {\n  organism: E_coli\n  promoter: pTet\n}\n');
  const withSeal = dbtl.buildCommitMessage({ phase: 'design', context: { circuit: 'demo', coverage: report.seal } });
  assert.match(withSeal.full, new RegExp('DBTL-Coverage: ' + report.seal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(dbtl.parseDbtlTrailers(withSeal.full).coverage, report.seal);
  const plain = dbtl.buildCommitMessage({ phase: 'design', context: { circuit: 'demo' } });
  assert.equal(plain.full.includes('DBTL-Coverage'), false);

  const base = { design: { name: 'demo', parts: [{ id: 'gfp', role: 'cds', sequence: 'ATGAAA' }] } };
  const locked = repro.createLock(base);
  const again = repro.createLock(base);
  assert.equal(locked.signature, again.signature);
  assert.equal(locked.payload.coverage, undefined);
  const sealed = repro.createLock(Object.assign({}, base, { coverage: report.seal }));
  assert.equal(sealed.payload.coverage, report.seal);
  assert.notEqual(sealed.signature, locked.signature);
  const fromLine = repro.environmentFromSource('coverage ' + report.seal + '\n');
  assert.equal(fromLine.coverage, report.seal);
});
