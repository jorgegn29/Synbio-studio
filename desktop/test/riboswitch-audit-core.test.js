'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/riboswitch-audit-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function messages(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.message).join('\n');
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

const THEO = 'GGCGAUACCAGCCGAAAGGCCCUUGGCAGCGUC';
const MTCT = 'AGUGAUACCAGCAUCGUCUUGAUGCCCUUGGCAGCACU';
const LYS = 'GGAGGAGCGCUUCCUUAUUGUUUAAGCAGCUCCGAGGACCUUGUUUGGAUGAUAGCUAUUUCUUUUGCUGGUCUUUGAAUAAAGCUUAAAAUAGCAGAAAGUAUCAUUGAAUGAAGG';
const XPT = 'GGAUCAUAUAAUCGCGUGGAUAUGGCACGCAAGUUUCUACCGGGCACCGUAAAUGUCCGACUAUGGUC';

const CLEAN = [
  'riboswitch theo {',
  '  type: "theophylline"',
  '  mechanism: "translational_ON"',
  '  target_gene: "lacZ"',
  '  kd: 0.1',
  '  dynamic_range: 20',
  '}',
].join('\n');

test('a declared theophylline riboswitch with the snippet fields reports I-RS', () => {
  const report = core.evaluateSource(CLEAN);
  assert.equal(report.designs.length, 1);
  assert.equal(codes(CLEAN).includes('I-RS'), true, messages(CLEAN));
  assert.equal(codes(CLEAN).some((code) => code.indexOf('W-RS-') === 0), false, messages(CLEAN));
  assert.match(messages(CLEAN), /Jenison/);
  assert.match(messages(CLEAN), /Desai/);
  assert.match(messages(CLEAN), /Gallivan/);
  assert.match(messages(CLEAN), /Sin red/);
  assert.match(messages(CLEAN), /no predice ON\/OFF/);
  assert.match(messages(CLEAN), /no calcula Kd/);
  assert.match(messages(CLEAN), /no pliega/);
  assert.match(messages(CLEAN), /del bloque/);
  assert.equal(messages(CLEAN).includes('de el bloque'), false);
});

test('theophylline aptamer sequences that carry the Jenison motifs stay without W-RS-SEQ', () => {
  [THEO, MTCT].forEach((seq) => {
    const text = CLEAN.replace('}', '  aptamer: "' + seq + '"\n}');
    assert.equal(codes(text).includes('W-RS-SEQ'), false, seq + ' ' + messages(text));
    assert.equal(codes(text).includes('I-RS'), true, messages(text));
  });
});

test('Riboswitch type annotations, comments, empty blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const hello = fs.readFileSync(path.join(__dirname, '../../examples/hello-biology.bio'), 'utf8');
  assert.match(hello, /let sensor: Riboswitch = sense\("HER2"\)/);
  assert.deepEqual(core.evaluateSource(hello).diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch(hello), false);
  assert.deepEqual(diag.runDiagnostics(hello).filter((item) => item.source === 'RiboswitchAudit'), []);

  assert.deepEqual(core.evaluateSource('riboswitch { }\n').diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch('riboswitch { }\n'), false);
  assert.deepEqual(core.evaluateSource('// riboswitch theo { type: "theophylline" kd: 0.1 }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('/* riboswitch { type: "guanine" mechanism: "translational_OFF" } */\n').diagnostics, []);
  assert.equal(core.hasDeclaredRiboswitch('riboswitch: note\n'), false);
  assert.deepEqual(core.evaluateSource('toehold { sequence: "' + THEO + '" }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('hammerhead { sequence: "' + THEO + '" }\n').diagnostics, []);

  const hidden = '/* riboswitch { type: "theophylline" kd: 0.1 } */\n';
  [hidden, hello, 'gene: GFP\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RiboswitchAudit'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'RiboswitchAudit').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 6);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RiboswitchAudit'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'RiboswitchAudit'), []);
});

test('an unknown ligand type emits W-RS-TYPE', () => {
  const bad = CLEAN.replace('theophylline', 'caffeine');
  assert.equal(codes(bad).includes('W-RS-TYPE'), true, messages(bad));
  assert.equal(codes(bad).includes('I-RS'), false, messages(bad));
  assert.match(messages(bad), /clase no cubierta por esta auditoría/);
});

test('known natural riboswitch classes are not W-RS-TYPE', () => {
  ['TPP', 'FMN', 'SAM', 'glycine', 'cobalamin', 'fluoride', 'c-di-GMP', 'preQ1'].forEach((ligand) => {
    const text = CLEAN.replace('theophylline', ligand);
    assert.equal(codes(text).includes('W-RS-TYPE'), false, ligand + ' ' + messages(text));
    assert.equal(codes(text).includes('W-RS-SEQ'), false, ligand + ' ' + messages(text));
  });
});

test('a theophylline type whose aptamer lacks the Jenison motifs emits W-RS-SEQ', () => {
  const bad = CLEAN.replace('}', '  aptamer: "' + LYS + '"\n}');
  assert.equal(codes(bad).includes('W-RS-SEQ'), true, messages(bad));
  assert.match(messages(bad), /AUACCA/);
  assert.match(messages(bad), /Jenison/);
});

test('a guanine type whose sequence is the theophylline aptamer emits W-RS-SEQ', () => {
  const text = [
    'riboswitch g {',
    '  type: "guanine"',
    '  mechanism: "translational_OFF"',
    '  sequence: "' + THEO + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-RS-SEQ'), true, messages(text));
});

test('the xpt guanine aptamer is not rejected by the unused engine consensus', () => {
  const text = [
    'riboswitch xpt {',
    '  type: "guanine"',
    '  mechanism: "transcription_off"',
    '  aptamer: "' + XPT + '"',
    '}',
  ].join('\n');
  assert.equal(codes(text).includes('W-RS-SEQ'), false, messages(text));
  assert.equal(codes(text).includes('W-RS-CLASS'), false, messages(text));
});

test('lysine sequences are not scored with the nonspecific GGA-UCC consensus', () => {
  const matched = [
    'riboswitch lys {',
    '  type: "lysine"',
    '  mechanism: "translational_OFF"',
    '  sequence: "' + LYS + '"',
    '}',
  ].join('\n');
  assert.equal(codes(matched).includes('W-RS-SEQ'), false, messages(matched));

  const unmatched = matched.replace(LYS, 'CCCCAAAAGGGGUUUUAAAACCCCGGGG');
  assert.equal(codes(unmatched).includes('W-RS-SEQ'), false, messages(unmatched));

  const theoOnLysine = matched.replace(LYS, THEO);
  assert.equal(codes(theoOnLysine).includes('W-RS-SEQ'), true, messages(theoOnLysine));
});

test('a translational mechanism with a declared platform and no Shine-Dalgarno emits W-RS-SD', () => {
  const bad = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n  host: E_coli\n}');
  assert.equal(codes(bad).includes('W-RS-SD'), true, messages(bad));
  assert.match(messages(bad), /Shine-Dalgarno/);
  assert.match(messages(bad), /heuríst/);

  const ok = CLEAN.replace('}', '  platform: "AGGAGGUAAUAUG"\n  host: E_coli\n}');
  assert.equal(codes(ok).includes('W-RS-SD'), false, messages(ok));

  const aptamerOnly = CLEAN.replace('}', '  aptamer: "' + THEO + '"\n}');
  assert.equal(codes(aptamerOnly).includes('W-RS-SD'), false, messages(aptamerOnly));

  const yeast = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n  host: S_cerevisiae\n}');
  assert.equal(codes(yeast).includes('W-RS-SD'), false, messages(yeast));
});

test('a mechanism that contradicts the characterized class emits W-RS-CLASS as a warning', () => {
  const guanineOn = [
    'riboswitch g {',
    '  type: "guanine"',
    '  mechanism: "translational_ON"',
    '  kd: 0.1',
    '}',
  ].join('\n');
  assert.equal(codes(guanineOn).includes('W-RS-CLASS'), true, messages(guanineOn));
  assert.match(messages(guanineOn), /aviso/);
  assert.match(messages(guanineOn), /Mandal/);
  assert.equal(core.evaluateSource(guanineOn).diagnostics.find((item) => item.code === 'W-RS-CLASS').severity, 'warning');

  const adenineOff = [
    'riboswitch a {',
    '  type: "adenine"',
    '  mechanism: "translational_OFF"',
    '}',
  ].join('\n');
  assert.equal(codes(adenineOff).includes('W-RS-CLASS'), true, messages(adenineOff));

  const lysineOn = [
    'riboswitch lys {',
    '  type: "lysine"',
    '  mechanism: "translational_ON"',
    '}',
  ].join('\n');
  assert.equal(codes(lysineOn).includes('W-RS-CLASS'), true, messages(lysineOn));
  assert.match(messages(lysineOn), /Grundy/);

  const theoOff = CLEAN.replace('translational_ON', 'translational_OFF');
  assert.equal(codes(theoOff).includes('W-RS-CLASS'), false, messages(theoOff));
});

test('mechanism arrows are read without stripping the arrow first', () => {
  ['OFF->ON', 'OFF→ON', 'OFF>ON'].forEach((mech) => {
    const text = [
      'riboswitch g {',
      '  type: "guanine"',
      '  mechanism: "' + mech + '"',
      '}',
    ].join('\n');
    assert.equal(codes(text).includes('W-RS-CLASS'), true, mech + ' ' + messages(text));
  });

  const theo = CLEAN.replace('translational_ON', 'OFF->ON');
  assert.equal(codes(theo).includes('W-RS-CLASS'), false, messages(theo));
  assert.equal(codes(theo).includes('W-RS-MECH'), false, messages(theo));
});

test('kd and dynamic_range must be positive numbers and invalid values are not rewritten', () => {
  ['0', '-0.1', 'abc', '1.2.3', '0.0'].forEach((raw) => {
    const text = CLEAN.replace('kd: 0.1', 'kd: ' + raw);
    const found = codes(text);
    assert.equal(found.includes('W-RS-KD'), true, raw + ' ' + messages(text));
    assert.equal(found.includes('I-RS'), false, raw + ' ' + messages(text));
    assert.match(messages(text), new RegExp(raw.replace('.', '\\.')));
  });

  ['0', '-20', 'nope', '2.5.1'].forEach((raw) => {
    const text = CLEAN.replace('dynamic_range: 20', 'dynamic_range: ' + raw);
    assert.equal(codes(text).includes('W-RS-RANGE'), true, raw + ' ' + messages(text));
    assert.equal(codes(text).includes('I-RS'), false, raw + ' ' + messages(text));
  });

  assert.equal(codes(CLEAN).includes('W-RS-KD'), false, messages(CLEAN));
  assert.equal(codes(CLEAN).includes('W-RS-RANGE'), false, messages(CLEAN));
});

test('kd accepts concentration units and scientific notation, and dynamic_range accepts x or fold', () => {
  ['0.1 uM', '100 nM', '1e-7', '1e-7 M', '50 µM', '50 μM', '2 pM', '3 mM', '0.1nm', '0.1 um', '0.1NM'].forEach((raw) => {
    const text = CLEAN.replace('kd: 0.1', 'kd: ' + raw);
    assert.equal(codes(text).includes('W-RS-KD'), false, raw + ' ' + messages(text));
  });
  ['0 uM', '-1e-7', 'nM'].forEach((raw) => {
    const text = CLEAN.replace('kd: 0.1', 'kd: ' + raw);
    assert.equal(codes(text).includes('W-RS-KD'), true, raw + ' ' + messages(text));
  });
  ['20x', '20X', '20-fold', '20-Fold', '20 fold', '20×'].forEach((raw) => {
    const text = CLEAN.replace('dynamic_range: 20', 'dynamic_range: ' + raw);
    assert.equal(codes(text).includes('W-RS-RANGE'), false, raw + ' ' + messages(text));
  });
  const zeroFold = CLEAN.replace('dynamic_range: 20', 'dynamic_range: 0x');
  assert.equal(codes(zeroFold).includes('W-RS-RANGE'), true, messages(zeroFold));
});

test('an RBS part name is not treated as an invalid sequence or a platform without Shine-Dalgarno', () => {
  const named = CLEAN.replace('}', '  rbs: "BBa_B0034"\n  host: E_coli\n}');
  assert.equal(codes(named).includes('W-RS-CHARS'), false, messages(named));
  assert.equal(codes(named).includes('W-RS-SD'), false, messages(named));

  const unknown = CLEAN.replace('}', '  platform: "BBa_B0035"\n  host: E_coli\n}');
  assert.equal(codes(unknown).includes('W-RS-CHARS'), false, messages(unknown));
  assert.equal(codes(unknown).includes('W-RS-SD'), false, messages(unknown));

  const custom = CLEAN.replace('}', '  rbs: "myRbs"\n  host: E_coli\n}');
  assert.equal(codes(custom).includes('W-RS-CHARS'), false, messages(custom));
  assert.equal(codes(custom).includes('W-RS-SD'), false, messages(custom));
});

test('known RBS parts and their literal AGGAA cores do not emit W-RS-SD', () => {
  assert.equal(core.resolveRbsPart('BBa_B0034'), 'AAAGAGGAGAAA');
  assert.equal(core.resolveRbsPart('BBa_B0032'), 'TCACACAGGAAAG');
  assert.equal(core.resolveRbsPart('BBa_B0031'), 'TCACACAGGAAACC');
  assert.equal(core.resolveRbsPart('B0031'), 'TCACACAGGAAACC');
  assert.equal(core.resolveRbsPart('BBa_B0035'), '');

  ['BBa_B0031', 'BBa_B0032', 'B0031', 'B0032'].forEach((part) => {
    const text = CLEAN.replace('}', '  rbs: "' + part + '"\n  host: E_coli\n}');
    assert.equal(codes(text).includes('W-RS-SD'), false, part + ' ' + messages(text));
    assert.equal(codes(text).includes('W-RS-CHARS'), false, part + ' ' + messages(text));
  });

  ['TCACACAGGAAAG', 'TCACACAGGAAACC'].forEach((seq) => {
    const text = CLEAN.replace('}', '  platform: "' + seq + '"\n  host: E_coli\n}');
    assert.equal(codes(text).includes('W-RS-SD'), false, seq + ' ' + messages(text));
  });
});

test('a mostly nucleotide platform with a bad letter still emits W-RS-CHARS', () => {
  const bad = CLEAN.replace('}', '  platform: "AGGAGGX"\n  host: E_coli\n}');
  assert.equal(codes(bad).includes('W-RS-CHARS'), true, messages(bad));
  assert.equal(codes(bad).includes('I-RS'), false, messages(bad));

  const prefixed = CLEAN.replace('}', '  platform: "rna: AGGAGGX"\n  host: E_coli\n}');
  assert.equal(codes(prefixed).includes('W-RS-CHARS'), true, messages(prefixed));

  const catalog = 'sequence plat = "AGGAGGX"\n' + CLEAN.replace('}', '  platform: plat\n  host: E_coli\n}');
  assert.equal(codes(catalog).includes('W-RS-CHARS'), true, messages(catalog));
});

test('tetracycline does not emit W-RS-SD unless a bacterial host is declared', () => {
  const base = [
    'riboswitch tet {',
    '  type: "tetracycline"',
    '  mechanism: "translational_OFF"',
    '  platform: "CCCCAAAAUUUUGGGG"',
    '}',
  ].join('\n');
  assert.equal(codes(base).includes('W-RS-SD'), false, messages(base));
  assert.equal(codes(base.replace('}', '  host: S_cerevisiae\n}')).includes('W-RS-SD'), false);
  assert.equal(codes(base.replace('}', '  host: E_coli\n}')).includes('W-RS-SD'), true, messages(base.replace('}', '  host: E_coli\n}')));
});

test('eukaryotic host names are accent-folded', () => {
  ['mamífero', 'eukaryotic', 'eucariota', 'mouse', 'ratón', 'HeLa'].forEach((host) => {
    const text = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n  host: ' + host + '\n}');
    assert.equal(codes(text).includes('W-RS-SD'), false, host + ' ' + messages(text));
  });
});

test('inhibidor is read as OFF and adenine still warns W-RS-CLASS', () => {
  const adenine = [
    'riboswitch a {',
    '  type: "adenine"',
    '  mechanism: "inhibidor"',
    '}',
  ].join('\n');
  assert.equal(codes(adenine).includes('W-RS-MECH'), false, messages(adenine));
  assert.equal(codes(adenine).includes('W-RS-CLASS'), true, messages(adenine));
});

test('short host tokens are whole words and common strain spellings still classify', () => {
  const missingSd = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n}');
  ['Serratia marcescens', 'Rathayibacter'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), true, host + ' ' + messages(text));
  });

  ['E_coli', 'E. coli', 'BL21(DE3)', 'DH5α', 'K-12'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), true, host + ' ' + messages(text));
  });

  ['HEK293', 'HEK293T', 'CHO-K1', 'Kluyveromyces lactis', 'Cricetulus griseus'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), false, host + ' ' + messages(text));
  });

  const strepto = missingSd.replace('}', '  host: "Streptomyces griseus"\n}');
  assert.equal(codes(strepto).includes('W-RS-SD'), true, messages(strepto));

  const lactis = missingSd.replace('}', '  host: "Lactococcus lactis"\n}');
  assert.equal(codes(lactis).includes('W-RS-SD'), true, messages(lactis));
});

test('lactis needs Lactococcus or L., and common host spellings still classify', () => {
  const missingSd = CLEAN.replace('}', '  platform: "CCCCAAAAUUUUGGGG"\n}');
  const tet = [
    'riboswitch tet {',
    '  type: "tetracycline"',
    '  mechanism: "translational_OFF"',
    '  platform: "CCCCAAAAUUUUGGGG"',
    '}',
  ].join('\n');

  ['K. lactis', 'Kluyveromyces lactis', 'CHOK1', 'iPSCs', 'plants', 'plantas', 'humans', 'humanos', 'yeasts', 'levaduras', 'rats', 'mice'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), false, host + ' ' + messages(text));
  });

  ['L. lactis', 'Lactococcus lactis', 'DH10B', 'TOP10F\'', 'BL21DE3', 'bacterium', 'prokaryote', 'prokaryotic', 'procariota'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), true, host + ' ' + messages(text));
  });

  const bare = tet.replace('}', '  host: "lactis"\n}');
  assert.equal(codes(bare).includes('W-RS-SD'), false, messages(bare));
  const abbreviated = tet.replace('}', '  host: "L. lactis"\n}');
  assert.equal(codes(abbreviated).includes('W-RS-SD'), true, messages(abbreviated));
  const yeast = tet.replace('}', '  host: "K. lactis"\n}');
  assert.equal(codes(yeast).includes('W-RS-SD'), false, messages(yeast));

  ['Serratia marcescens', 'Rathayibacter', 'Lactobacillus plantarum', 'cholerae'].forEach((host) => {
    const text = missingSd.replace('}', '  host: "' + host + '"\n}');
    assert.equal(codes(text).includes('W-RS-SD'), true, host + ' ' + messages(text));
  });
});

test('restored host spellings classify in the module and the diagnostics engine', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  function theo(host) {
    return [
      'riboswitch x {',
      '  type: theophylline',
      '  mechanism: translational_ON',
      '  platform: "CUUACUACUACUACUA"',
      '  host: "' + host + '"',
      '}',
    ].join('\n');
  }
  function tet(host) {
    return [
      'riboswitch x {',
      '  type: tetracycline',
      '  mechanism: translational_ON',
      '  platform: "CUUACUACUACUACUA"',
      '  host: "' + host + '"',
      '}',
    ].join('\n');
  }
  function moduleHas(text, code) {
    return codes(text).includes(code);
  }
  function engineHas(text, code) {
    return diag.runDiagnostics(text).some((item) => item.code === code);
  }

  const eukaryotes = [
    'humana', 'humanas', 'célula humana', 'células humanas', 'línea celular humana',
    'rata', 'ratas', 'ratones', 'rattus', 'rata Wistar', 'Rattus norvegicus',
    'HEK293FT', 'HEK-293FT', 'HEK293MSR', 'HEK293EBNA', 'HEK293EBNA1', 'HEK293T17',
    'CHOK1SV', 'CHOZN', 'CHOS', 'CHOGS', 'CHODG44', 'CHODXB11', 'ExpiCHO', 'ExpiCHOS',
    'hiPSC', 'hiPSCs', 'plantae', 'HeLaS3', 'HeLa229', 'JurkatE6',
    'Kluyveromyces lactis', 'K. lactis', 'Cricetulus griseus',
    'CHOK1', 'iPSCs',
    'plants', 'plantas', 'humans', 'humanos', 'yeasts', 'levaduras', 'rats', 'mice',
  ];
  eukaryotes.forEach((host) => {
    const text = theo(host);
    assert.equal(moduleHas(text, 'W-RS-SD'), false, host + ' ' + messages(text));
  });
  ['humana', 'rata Wistar', 'HEK293FT', 'HEK-293FT', 'CHOK1SV', 'ExpiCHO', 'hiPSC', 'HeLaS3', 'K. lactis'].forEach((host) => {
    assert.equal(engineHas(theo(host), 'W-RS-SD'), false, host);
  });

  const bacteria = [
    'cyanobacteria', 'cyanobacterium', 'cyanobacterial', 'cianobacteria', 'cianobacterias',
    'cianobacteriano', 'cianobacteriana',
    'Lactobacillus', 'Lactiplantibacillus', 'Lacticaseibacillus', 'Limosilactobacillus',
    'Levilactobacillus', 'Latilactobacillus', 'Ligilactobacillus', 'Lentilactobacillus',
    'Companilactobacillus', 'Fructilactobacillus', 'Apilactobacillus',
    'L. plantarum', 'L. casei', 'L. rhamnosus', 'L. acidophilus', 'L. reuteri', 'L. brevis',
    'L. fermentum', 'L. delbrueckii', 'L. helveticus', 'L. salivarius', 'L. paracasei',
    'L. sakei', 'L. gasseri', 'L. johnsonii', 'L. bulgaricus',
    'S. lactis', 'L. lactis', 'Lactococcus lactis', 'Lactobacillus plantarum',
    'Geobacillus', 'Paenibacillus', 'Lysinibacillus', 'Halobacillus', 'Brevibacillus',
    'Alicyclobacillus', 'Anoxybacillus',
    'Bradyrhizobium', 'Mesorhizobium', 'Sinorhizobium', 'Azorhizobium', 'Allorhizobium',
    'Proteobacteria', 'Actinobacteria', 'Enterobacteria', 'micobacteria', 'micobacterias',
    'Alphaproteobacteria', 'Gammaproteobacteria',
    'mycoplasmas', 'vibrios', 'salmonellae', 'K 12', 'Nissle1917', 'JM109DE3',
    'BL21DE3pLysS', 'BL21Rosetta', 'BL21DE3', 'DH10B', 'TOP10F\'', 'Streptomyces griseus',
    'bacteriano', 'bacteriana', 'bacterianos', 'bacterianas', 'bacteriales',
    'célula bacteriana', 'huésped bacteriano', 'proteobacteriano',
  ];
  bacteria.forEach((host) => {
    const text = tet(host);
    assert.equal(moduleHas(text, 'W-RS-SD'), true, host + ' ' + messages(text));
  });
  ['cyanobacteria', 'L. plantarum', 'S. lactis', 'Geobacillus', 'Bradyrhizobium', 'K 12', 'BL21DE3pLysS', 'Nissle1917', 'huésped bacteriano', 'proteobacteriano'].forEach((host) => {
    assert.equal(engineHas(tet(host), 'W-RS-SD'), true, host);
  });

  ['Serratia marcescens', 'Rathayibacter', 'lactis', 'cholerae', 'Halobacterium', 'Methanobacterium'].forEach((host) => {
    assert.equal(moduleHas(tet(host), 'W-RS-SD'), false, host + ' ' + messages(tet(host)));
  });
  assert.equal(engineHas(tet('Serratia marcescens'), 'W-RS-SD'), false);
  assert.equal(engineHas(tet('lactis'), 'W-RS-SD'), false);
  assert.equal(engineHas(tet('Halobacterium'), 'W-RS-SD'), false);
  assert.equal(engineHas(tet('Methanobacterium'), 'W-RS-SD'), false);
});

test('repression and activation mechanism words keep arrow polarity', () => {
  const guanineRepress = [
    'riboswitch g {',
    '  type: "guanine"',
    '  mechanism: "repression"',
    '}',
  ].join('\n');
  assert.equal(codes(guanineRepress).includes('W-RS-MECH'), false, messages(guanineRepress));
  assert.equal(codes(guanineRepress).includes('W-RS-CLASS'), false, messages(guanineRepress));

  const guanineActivate = guanineRepress.replace('repression', 'activation');
  assert.equal(codes(guanineActivate).includes('W-RS-CLASS'), true, messages(guanineActivate));

  const spanish = guanineRepress.replace('repression', 'represión');
  assert.equal(codes(spanish).includes('W-RS-MECH'), false, messages(spanish));

  const arrow = guanineRepress.replace('repression', 'OFF->ON');
  assert.equal(codes(arrow).includes('W-RS-CLASS'), true, messages(arrow));
});

test('catalog sequence references resolve only in sequence fields', () => {
  const kdRef = 'sequence kdref = "0.1"\nriboswitch { type: "theophylline" mechanism: "translational_ON" kd: kdref }\n';
  assert.equal(codes(kdRef).includes('W-RS-KD'), true, messages(kdRef));

  const typeRef = 'sequence typeref = "theophylline"\nriboswitch { type: typeref mechanism: "translational_ON" kd: 0.1 }\n';
  assert.equal(core.evaluateSource(typeRef).designs[0].type.text, 'typeref');
  assert.equal(codes(typeRef).includes('W-RS-TYPE'), true, messages(typeRef));

  const seqRef = 'sequence apt = "' + THEO + '"\nriboswitch { type: "theophylline" aptamer: apt }\n';
  assert.equal(core.evaluateSource(seqRef).designs[0].aptamer.rna.indexOf('AUACCA') >= 0, true);
});

test('invalid letters emit W-RS-CHARS', () => {
  const bad = CLEAN.replace('}', '  aptamer: "' + THEO + 'X"\n}');
  assert.equal(codes(bad).includes('W-RS-CHARS'), true, messages(bad));
});

test('catalog references, empty prefixes, next-line braces and quoted braces parse like rules 47-51', () => {
  const named = [
    'sequence apt = "' + THEO + '"',
    'riboswitch rec {',
    '  type: "theophylline"',
    '  mechanism: "translational_ON"',
    '  aptamer: apt',
    '  kd: 0.1',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredRiboswitch(named), true);
  assert.equal(core.evaluateSource(named).designs[0].aptamer.rna.indexOf('AUACCA') >= 0, true);

  const emptyRef = 'sequence empty_ref = "   "\nriboswitch { aptamer: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nriboswitch { sequence: sep_ref }\n';
  [emptyRef, sepRef, 'riboswitch { aptamer: "rna:   " }', 'riboswitch { sequence: "   " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.hasDeclaredRiboswitch(text), false, text);
  });

  const next = ['riboswitch theo', '', '// note', '{', '  type: "theophylline"', '  mechanism: "translational_ON"', '  kd: 0.1', '}'].join('\n');
  assert.equal(core.hasDeclaredRiboswitch(next), true);

  const quoted = 'riboswitch {\n  type: "theophylline"\n  aptamer: "' + THEO.slice(0, 4) + '}' + THEO.slice(4) + '"\n}\n';
  const report = core.evaluateSource(quoted);
  assert.equal(report.designs.length, 1);
});

test('a bare value stops at the next key and does not swallow the following field', () => {
  const text = 'riboswitch theo {\n  type: theophylline mechanism: translational_ON\n  kd: 0.1 dynamic_range: 20\n}\n';
  const design = core.evaluateSource(text).designs[0];
  assert.equal(design.type.text, 'theophylline');
  assert.equal(design.mechanism.text, 'translational_ON');
  assert.equal(design.kd.text, '0.1');
  assert.equal(design.range.text, '20');
  assert.equal(codes(text).includes('I-RS'), true, messages(text));
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-RS'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RiboswitchAudit').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'RiboswitchAudit').rule, 52);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/riboswitch-audit-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1126\/science\.7510417/);
  assert.match(file, /10\.1021\/ja048634j/);
  assert.match(file, /SynBioRiboswitchAudit/);
  assert.equal(file.includes('de el'), false);
  assert.match(file, /no predice ON\/OFF/);
  assert.match(file, /no calcula Kd/);
  assert.match(file, /no pliega/);
  assert.match(file, /regla 47/);
  assert.match(file, /rna-structure-engine/);
  assert.equal(file.includes('Humanidad'), false);
  assert.equal(file.includes('[AG]CUACCAG'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const prevAt = html.indexOf('panels/base-editor-window-core.js');
  const coreAt = html.indexOf('panels/riboswitch-audit-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt > prevAt && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'RiboswitchAudit');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 52);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 47 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'RiboswitchAudit'), false);

  const samples = [
    CLEAN,
    'riboswitch { type: "caffeine" kd: 0.1 }',
    'let sensor: Riboswitch = sense("HER2")',
    'toehold { sequence: "' + THEO + '" }',
    'gene: GFP',
    '',
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'RiboswitchAudit');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'RiboswitchAudit').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});

test('rule 47 and the RNA folder still ignore a riboswitch block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const text = CLEAN.replace('}', '  aptamer: "' + THEO + '"\n}');
  assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'ToeholdSwitch'), false);
  assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'HammerheadRibozyme'), false);
});
