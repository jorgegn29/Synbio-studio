'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/transcript-fidelity-core.js');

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

function crypticCds(extraPad) {
  const prefix = 'ATGGCCGCCGCCGCC';
  const afterDonor = 'GTAAGT';
  const pad1 = 'A'.repeat(24 + (extraPad || 0));
  const branch = 'CTGAT';
  const pad2 = 'A'.repeat(16);
  const tract = 'TTTTTCCCCCTT';
  const acceptor = 'CAGG';
  const tail = 'GCCGCCGCCTAA';
  return prefix + 'CAG' + afterDonor + pad1 + branch + pad2 + tract + acceptor + tail;
}

function yeastCrypticCds() {
  const prefix = 'ATGGCCGCCGCCGCC';
  const afterDonor = 'GTATGT';
  const pad1 = 'A'.repeat(24);
  const branch = 'TACTAAC';
  const pad2 = 'A'.repeat(14);
  const tract = 'TTTTTCCCCCTT';
  const acceptor = 'CAGG';
  const tail = 'GCCGCCGCCTAA';
  return prefix + 'CAG' + afterDonor + pad1 + branch + pad2 + tract + acceptor + tail;
}

const CLEAN = [
  'transcript_fidelity clean {',
  '  host: HEK293',
  '  utr5: "GCCACC"',
  '  sequence: "ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA"',
  '}',
].join('\n');

const FRAMESHIFT = crypticCds(1);
const INFRAME = crypticCds(0);

test('paired cryptic splice with frameshift reports E-RNA and a verified synonymous suggestion', () => {
  const text = 'transcript_fidelity splice {\n  host: HEK293\n  sequence: "' + FRAMESHIFT + '"\n}\n';
  const report = core.evaluateSource(text);
  const hit = report.diagnostics.find((item) => item.code === 'E-RNA' && /cambia el marco/.test(item.message));
  assert.ok(hit, messages(text));
  assert.match(hit.message, /Sugerencia sinónima de solo lectura/);
  assert.ok(hit.suggestion);
  const edited = FRAMESHIFT.slice(0, hit.suggestion.position - 1)
    + hit.suggestion.to
    + FRAMESHIFT.slice(hit.suggestion.position);
  assert.equal(core.scanCryptic(edited, false, []).length, 0);
  const protein = (dna) => {
    const table = { TTT: 'F', TTC: 'F', TTA: 'L', TTG: 'L', TCT: 'S', TCC: 'S', TCA: 'S', TCG: 'S', TAT: 'Y', TAC: 'Y', TAA: '*', TAG: '*', TGT: 'C', TGC: 'C', TGA: '*', TGG: 'W', CTT: 'L', CTC: 'L', CTA: 'L', CTG: 'L', CCT: 'P', CCC: 'P', CCA: 'P', CCG: 'P', CAT: 'H', CAC: 'H', CAA: 'Q', CAG: 'Q', CGT: 'R', CGC: 'R', CGA: 'R', CGG: 'R', ATT: 'I', ATC: 'I', ATA: 'I', ATG: 'M', ACT: 'T', ACC: 'T', ACA: 'T', ACG: 'T', AAT: 'N', AAC: 'N', AAA: 'K', AAG: 'K', AGT: 'S', AGC: 'S', AGA: 'R', AGG: 'R', GTT: 'V', GTC: 'V', GTA: 'V', GTG: 'V', GCT: 'A', GCC: 'A', GCA: 'A', GCG: 'A', GAT: 'D', GAC: 'D', GAA: 'E', GAG: 'E', GGT: 'G', GGC: 'G', GGA: 'G', GGG: 'G' };
    let aa = '';
    for (let i = 0; i + 2 < dna.length; i += 3) aa += table[dna.slice(i, i + 3)] || 'X';
    return aa;
  };
  assert.equal(protein(FRAMESHIFT), protein(edited));
  assert.match(hit.message, /10\.1093\/nar\/15\.17\.7155/);
  assert.match(hit.message, /10\.1038\/s44318-026-00733-z/);
});

test('in-frame cryptic excision is a warning, and isolated GT/AG stay silent', () => {
  const paired = 'transcript_fidelity {\n  host: CHO\n  sequence: "' + INFRAME + '"\n}\n';
  assert.equal(codes(paired).includes('W-RNA'), true);
  assert.match(messages(paired), /deleción interna en marco/);

  const isolated = 'transcript_fidelity {\n  host: HEK293\n  sequence: "ATGGCCGTAAAAGCCGAATTCAAAGGGTAAATAGCTAA"\n}\n';
  assert.equal(core.scanCryptic('ATGGCCGTAAAAGCCGAATTCAAAGGGTAAATAGCTAA', false, []).length, 0);
  assert.equal(codes(isolated).includes('E-RNA'), false);
  assert.equal(/donante–aceptor/.test(messages(isolated)), false);
});

test('declared intron is respected in eukaryotes and flagged in E. coli', () => {
  const donorAt = FRAMESHIFT.indexOf('GTAAGT') + 1;
  const acceptorAt = FRAMESHIFT.indexOf('CAGG', donorAt) + 2;
  const euk = [
    'transcript_fidelity {',
    '  host: HEK293',
    '  intron: ' + donorAt + '-' + (acceptorAt + 1),
    '  sequence: "' + FRAMESHIFT + '"',
    '}',
  ].join('\n');
  assert.equal(/donante–aceptor/.test(messages(euk)), false);

  const prok = [
    'circuit Bug {',
    '  organism: E_coli',
    '  promoter: pLac',
    '  intron: 10-80',
    '  sequence bug = "' + FRAMESHIFT + '"',
    '}',
  ].join('\n');
  assert.equal(core.hasDeclaredTranscriptFidelity(prok), true);
  assert.equal(codes(prok).includes('E-RNA'), true);
  assert.match(messages(prok), /intrón espliceosomal/);
  assert.match(messages(prok), /procariota/);
});

function mulberry32(seed) {
  let t = seed >>> 0;
  return function () {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function randomCds(rng, codons) {
  const bases = 'ACGT';
  let dna = 'ATG';
  for (let i = 1; i < codons - 1; i += 1) {
    let codon = '';
    do {
      codon = bases[Math.floor(rng() * 4)] + bases[Math.floor(rng() * 4)] + bases[Math.floor(rng() * 4)];
    } while (codon === 'TAA' || codon === 'TAG' || codon === 'TGA');
    dna += codon;
  }
  return dna + 'TAA';
}

function intronCds(intronLen) {
  const prefix = 'ATGGCCGCCGCCGCCCAG';
  const intron = new Array(intronLen).fill('A');
  'GTAAGT'.split('').forEach((base, i) => { intron[i] = base; });
  intron[intronLen - 2] = 'A';
  intron[intronLen - 1] = 'G';
  const tract = 'TTTTTCCCCCTT';
  const tractAt = intronLen - 2 - tract.length;
  tract.split('').forEach((base, i) => { intron[tractAt + i] = base; });
  const branch = 'CTGAT';
  const branchAt = intronLen - 2 - 24;
  branch.split('').forEach((base, i) => { intron[branchAt + i] = base; });
  return prefix + intron.join('') + 'GGCCGCCGCCTAA';
}

test('internal PAS with downstream element is an error; isolated hexamer is a warning; terminal 3 UTR stays quiet', () => {
  const isolated = 'ATGGCCGCCGCCAATAAAGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA';
  const withDse = 'ATGGCCGCCGCCAATAAATGTGTTTGGCCGCCGCCGCCGCCGCCGCCTAA';
  const terminal = 'ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA';
  const isoText = 'transcript_fidelity {\n  host: HeLa\n  sequence: "' + isolated + '"\n}\n';
  const dseText = 'transcript_fidelity {\n  host: HeLa\n  sequence: "' + withDse + '"\n}\n';
  const termText = 'transcript_fidelity {\n  host: HeLa\n  sequence: "' + terminal + '"\n  utr3: "AATAAATTTTTTGTAATA"\n  polya: "AATAAA"\n}\n';
  assert.equal(codes(isoText).includes('W-RNA'), true);
  assert.match(messages(isoText), /aislado/);
  assert.equal(codes(dseText).includes('E-RNA'), true);
  assert.match(messages(dseText), /GU\/U-rico/);
  assert.equal(/hexámero de poliadenilación|señal de poliadenilación interna/.test(messages(termText)), false);
});

test('ordinary random coding sequence does not turn nearly every internal PAS hexamer into E-RNA', () => {
  const rng = mulberry32(20261224);
  let withPas = 0;
  let pasError = 0;
  let pasWarn = 0;
  for (let i = 0; i < 400; i += 1) {
    const dna = randomCds(rng, 300);
    if (!/AATAAA|ATTAAA/.test(dna)) continue;
    withPas += 1;
    const text = 'transcript_fidelity {\n  host: HEK293\n  sequence: "' + dna + '"\n}\n';
    const report = core.evaluateSource(text);
    if (report.diagnostics.some((item) => item.code === 'E-RNA' && /poliadenilación interna/.test(item.message))) pasError += 1;
    if (report.diagnostics.some((item) => item.code === 'W-RNA' && /hexámero de poliadenilación/.test(item.message))) pasWarn += 1;
  }
  assert.ok(withPas >= 80, 'expected many random CDS to contain a PAS hexamer, got ' + withPas);
  assert.ok(pasError < withPas * 0.25, 'E-RNA PAS hits ' + pasError + ' of ' + withPas);
  assert.ok(pasWarn > pasError, 'isolated hexamers should usually be W-RNA, warn=' + pasWarn + ' error=' + pasError);
});

test('cryptic intron length is inclusive 60-5000 nt at the boundaries', () => {
  function flagged(len) {
    const dna = intronCds(len);
    const pairs = core.scanCryptic(dna, false, []);
    return pairs.some((pair) => pair.intronLen === len);
  }
  assert.equal(flagged(59), false);
  assert.equal(flagged(60), true);
  assert.equal(flagged(61), true);
  assert.equal(flagged(5000), true);
  assert.equal(flagged(5001), false);
  assert.equal(flagged(5002), false);
  const text60 = 'transcript_fidelity {\n  host: HEK293\n  sequence: "' + intronCds(60) + '"\n}\n';
  assert.match(messages(text60), /intrón 60 nt/);
  const text5000 = 'transcript_fidelity {\n  host: HEK293\n  sequence: "' + intronCds(5000) + '"\n}\n';
  assert.match(messages(text5000), /intrón 5000 nt/);
});

test('cassette: nombre is not treated as a nucleotide sequence', () => {
  const real = 'ATGGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCGCCTAA';
  const text = [
    'circuit Named {',
    '  organism: HEK293',
    '  promoter: CMV',
    '  cassette: nombre',
    '  sequence real = "' + real + '"',
    '}',
  ].join('\n');
  const report = core.evaluateSource(text);
  assert.equal(report.diagnostics.some((item) => /fuera de A\/C\/G\/T\/U/.test(item.message)), false);
  assert.equal(report.designs[0].sequence.dna, real);
  assert.equal(core.hasDeclaredTranscriptFidelity(text), true);
});

test('overlapping out-of-frame uORF and weak main Kozak are reported', () => {
  const text = [
    'transcript_fidelity {',
    '  host: mammalian',
    '  utr5: "ACCATGGTTT"',
    '  sequence: "ATGCCCCCCCTAA"',
    '}',
  ].join('\n');
  const report = core.evaluateSource(text);
  assert.equal(report.diagnostics.some((item) => /uORF solapante fuera de marco/.test(item.message)), true);
  assert.equal(report.diagnostics.some((item) => /Kozak débil/.test(item.message)), true);
  assert.equal(core.kozakClass('TTTATGC', 3), 'weak');
  assert.equal(core.kozakClass('ACCATGG', 3), 'strong');
});

test('yeast donor GTATGT and branch TACTAAC are scored; mammalian PAS is not applied blindly', () => {
  const seq = yeastCrypticCds();
  assert.equal(core.isStrongDonor(seq, seq.indexOf('GTATGT'), true), true);
  assert.equal(core.isStrongDonor(seq, seq.indexOf('GTATGT'), false), false);
  const text = 'transcript_fidelity {\n  host: S. cerevisiae\n  sequence: "' + seq + '"\n}\n';
  assert.equal(/donante–aceptor/.test(messages(text)), true);

  const yeastPas = 'transcript_fidelity {\n  host: Pichia\n  sequence: "ATGGCCGCCGCCAATAAAGCCGCCGCCGCCGCCGCCGCCTAA"\n}\n';
  assert.equal(/hexámero de poliadenilación|señal de poliadenilación interna/.test(messages(yeastPas)), false);

  const yeastPasEff = 'transcript_fidelity {\n  host: yeast\n  sequence: "ATGTATATATGGCCGCCAATAAAGCCGCCGCCGCCGCCTAA"\n}\n';
  assert.equal(/hexámero de poliadenilación|señal de poliadenilación interna/.test(messages(yeastPasEff)), true);
});

test('missing sequences stay deterministic and generic CDS without eukaryotic context stays silent', () => {
  const missing = 'transcript_fidelity {\n  host: HEK293\n}\n';
  const first = core.evaluateSource(missing);
  const second = core.evaluateSource(missing);
  assert.deepEqual(first.diagnostics, second.diagnostics);
  assert.equal(first.diagnostics.some((item) => item.code === 'W-RNA' && /no declara una secuencia/.test(item.message)), true);

  const generic = 'cds: "' + FRAMESHIFT + '"\nhost: HEK293\n';
  assert.deepEqual(core.evaluateSource(generic).diagnostics, []);
  assert.equal(core.hasDeclaredTranscriptFidelity(generic), false);

  const seqOnly = 'sequence gfp = "' + FRAMESHIFT + '"\n';
  assert.deepEqual(core.evaluateSource(seqOnly).diagnostics, []);

  const eukCassette = 'circuit mammalian {\n  organism: HEK293\n  promoter: CMV\n  sequence g = "' + FRAMESHIFT + '"\n}\n';
  assert.equal(core.hasDeclaredTranscriptFidelity(eukCassette), true);
  assert.equal(codes(eukCassette).includes('E-RNA'), true);
});

test('comments, foreign blocks, examples and parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.deepEqual(core.evaluateSource('gene: GFP\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('mrna {\n  sequence: "ATGGCCGCCTAA"\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('intein {\n  intein: Mxe GyrA\n}\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('// transcript_fidelity { sequence: "ATGGCCGCCTAA" }\n').diagnostics, []);
  assert.equal(core.hasDeclaredTranscriptFidelity('transcript_fidelity: note\n'), false);

  const hidden = '// transcript_fidelity { host: HEK293 sequence: "ATGGCCGCCTAA" }\n';
  [hidden, 'circuit Quiet {\n  gene: GFP\n}\n', ''].forEach((text) => {
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'TranscriptFidelity'), [], text);
    const status = coverage.evaluate(text).inventory.find((item) => item.source === 'TranscriptFidelity').status;
    assert.equal(status, coverage.MISSING, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(path.join(__dirname, '../..'), file);
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], rel);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'TranscriptFidelity'), [], rel);
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'TranscriptFidelity'), []);
});

test('coverage stays aligned with the engine and the source file declares the limits', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  assert.equal(diag.runDiagnostics(CLEAN).some((item) => item.code === 'I-RNA'), true);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'TranscriptFidelity').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(CLEAN).inventory.find((item) => item.source === 'TranscriptFidelity').rule, 45);

  const ecoli = 'circuit Quiet {\n  organism: E_coli\n  promoter: pLac\n  gene: GFP\n}\n';
  assert.deepEqual(diag.runDiagnostics(ecoli).filter((item) => item.source === 'TranscriptFidelity'), []);
  assert.equal(coverage.evaluate(ecoli).inventory.find((item) => item.source === 'TranscriptFidelity').status, coverage.NOT_HOST);

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/transcript-fidelity-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1038\/s44318-026-00733-z/);
  assert.match(file, /10\.1093\/nar\/15\.17\.7155/);
  assert.match(file, /10\.1038\/263211a0/);
  assert.match(file, /10\.1002\/wrna\.116/);
  assert.match(file, /10\.1016\/0092-8674\(86\)90762-2/);
  assert.match(file, /SynBioTranscriptFidelity/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /Math\.round/);
  assert.equal(file.includes('de el'), false);
  assert.equal(/MaxEntScan/.test(file), true);
  assert.match(file, /No porta SpliceAI, MaxEntScan/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/transcript-fidelity-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  const coverageAt = html.indexOf('panels/diagnostic-coverage-core.js');
  assert.equal(coreAt >= 0 && coverageAt > coreAt && engineAt > coverageAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'TranscriptFidelity');
  assert.equal(row.status, coverage.NOT_HOST);
  assert.equal(row.rule, 45);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 44 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'TranscriptFidelity'), false);

  const samples = [
    CLEAN,
    'transcript_fidelity { host: HEK293 sequence: "' + FRAMESHIFT + '" }',
    'gene: GFP',
    'cds: "ATGGCCGCCTAA"',
    '',
    ecoli,
  ];
  samples.forEach((text) => {
    const engineOn = diag.runDiagnostics(text).some((item) => item.source === 'TranscriptFidelity');
    const covered = coverage.evaluate(text).inventory.find((item) => item.source === 'TranscriptFidelity').status === coverage.EXECUTED;
    assert.equal(engineOn, covered, text);
  });
});
