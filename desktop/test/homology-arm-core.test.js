'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/homology-arm-core.js');

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function block(body, head) {
  return (head || 'homology') + ' {\n' + body + '\n}\n';
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

function cleanArm(n, seed) {
  let x = seed >>> 0;
  const alphabet = 'ACGT';
  let seq = '';
  while (seq.length < n) {
    x ^= x << 13; x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5; x >>>= 0;
    seq += alphabet[x % 4];
  }
  seq = seq.slice(0, n);
  seq = seq.replace(/A{10,}/g, (run) => 'AC'.repeat(Math.ceil(run.length / 2)).slice(0, run.length));
  seq = seq.replace(/T{10,}/g, (run) => 'TG'.repeat(Math.ceil(run.length / 2)).slice(0, run.length));
  seq = seq.replace(/G{6,}/g, (run) => 'GA'.repeat(Math.ceil(run.length / 2)).slice(0, run.length));
  seq = seq.replace(/C{6,}/g, (run) => 'CT'.repeat(Math.ceil(run.length / 2)).slice(0, run.length));
  return seq;
}

function gcSeq(n, gcCount) {
  let out = '';
  let left = gcCount;
  for (let i = 0; i < n; i += 1) {
    const remain = n - i;
    if (left > 0 && (left === remain || i % 2 === 0)) {
      out += i % 4 === 0 ? 'G' : 'C';
      left -= 1;
    } else {
      out += i % 2 === 0 ? 'A' : 'T';
    }
  }
  return out;
}

function uniquePair(nLeft, nRight, seed) {
  let left = cleanArm(nLeft, seed);
  let right = cleanArm(nRight, seed + 97);
  let guard = 0;
  while (guard < 40) {
    const shared = [];
    for (let i = 0; i + 12 <= left.length; i += 1) {
      if (right.includes(left.slice(i, i + 12))) shared.push(i);
    }
    const junction = left.slice(-12) === right.slice(0, 12);
    if (!shared.length && !junction) break;
    right = cleanArm(nRight, seed + 97 + guard + 1);
    guard += 1;
  }
  return { left: left, right: right };
}

const BACT = uniquePair(40, 42, 11);
const MAM = uniquePair(300, 310, 23);
const CARGO = cleanArm(24, 71);

test('healthy bacterial and mammalian arms with accents report only I-HDR and declare the limits', () => {
  const bacteria = block(
    '  left: "' + BACT.left + '"\n  right: "' + BACT.right + '"\n  host: "Escherichia coli"\n  cargo: "' + CARGO + '"',
    'recombineering ko1',
  );
  const bactReport = core.evaluateSource(bacteria);
  assert.deepEqual(bactReport.diagnostics.map((item) => item.code), ['I-HDR']);
  assert.equal(bactReport.designs[0].left.dna, BACT.left);
  assert.match(bactReport.diagnostics[0].message, /Brazo izquierdo 40 nt/);
  assert.match(bactReport.diagnostics[0].message, /Datsenko/);
  assert.match(bactReport.diagnostics[0].message, /genoma de referencia/);
  assert.match(bactReport.diagnostics[0].message, /eficiencia de corte CRISPR/);
  assert.equal(core.hostClass('Escherichia coli', 'recombineering'), 'bacteria');

  const mammal = 'hdr {\n  left_arm: "' + MAM.left + '"\n  ha_right: "' + MAM.right + '"\n  organism: "mamífero HEK293"\n}\n';
  const mamReport = core.evaluateSource(mammal);
  assert.deepEqual(mamReport.diagnostics.map((item) => item.code), ['I-HDR']);
  assert.equal(mamReport.designs[0].host.includes('mamifero'), true);
  assert.equal(core.hostClass(mamReport.designs[0].host, 'hdr'), 'mammal');
  assert.match(mamReport.diagnostics[0].message, /suelo 300 nt/);

  const yeast = 'knockin {\n  ha_left: "' + BACT.left + '"\n  arm_3: "' + BACT.right + '"\n  host: "levadura S. cerevisiae"\n}\n';
  assert.deepEqual(codes(yeast), ['I-HDR']);
  assert.equal(core.hostClass(core.evaluateSource(yeast).designs[0].host, 'knockin'), 'yeast');

  const plant = 'homology {\n  arm_5: "' + MAM.left + '"\n  right_arm: "' + MAM.right + '"\n  host: "planta Arabidopsis"\n}\n';
  assert.deepEqual(codes(plant), ['I-HDR']);
  assert.equal(core.hostClass('planta Arabidopsis', 'homology'), 'plant');

  const folded = 'homology {\n  left: "' + BACT.left + '"\n  right: "' + BACT.right + '"\n  host: "e. coli"\n}\n';
  assert.equal(core.hostClass(core.evaluateSource(folded).designs[0].host, 'homology'), 'bacteria');
});

test('short arms use the host floor and 40 / 300 themselves do not warn', () => {
  const shortBact = uniquePair(39, 42, 31);
  const shortText = block('  left: "' + shortBact.left + '"\n  right: "' + shortBact.right + '"\n  host: bacteria');
  assert.equal(codes(shortText).includes('W-HDR-SHORT'), true);
  assert.equal(BACT.left.length < core.MIN_BACTERIA, false);
  assert.equal(codes(block('  left: "' + BACT.left + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-SHORT'), false);

  const shortMam = uniquePair(299, 310, 41);
  assert.equal(codes('hdr {\n  left: "' + shortMam.left + '"\n  right: "' + shortMam.right + '"\n  organism: mamífero\n}\n').includes('W-HDR-SHORT'), true);
  assert.equal(MAM.left.length < core.MIN_MAMMAL, false);
  assert.equal(codes('hdr {\n  left: "' + MAM.left + '"\n  right: "' + MAM.right + '"\n  organism: mamífero\n}\n').includes('W-HDR-SHORT'), false);

  const ss = uniquePair(29, 42, 51);
  assert.equal(codes('hdr {\n  left: "' + ss.left + '"\n  right: "' + ss.right + '"\n  host: mamífero\n  format: ssODN\n}\n').includes('W-HDR-SHORT'), true);
  const ssOk = uniquePair(30, 32, 53);
  assert.equal(codes('hdr {\n  left: "' + ssOk.left + '"\n  right: "' + ssOk.right + '"\n  host: mamífero\n  format: ssODN\n}\n').includes('W-HDR-SHORT'), false);

  const noHost = uniquePair(39, 42, 61);
  assert.equal(codes(block('  left: "' + noHost.left + '"\n  right: "' + noHost.right + '"')).includes('W-HDR-SHORT'), true);
  assert.match(core.evaluateSource(block('  left: "' + BACT.left + '"\n  right: "' + BACT.right + '"')).diagnostics.find((item) => item.code === 'I-HDR').message, /suelo por defecto/);
});

test('asymmetry uses the rounded ratio and the exact 2.00 boundary does not warn', () => {
  const even = uniquePair(40, 80, 81);
  const evenRatio = 80 / 40;
  assert.equal(core.round2(evenRatio), 2.0);
  assert.equal(core.round2(evenRatio) > core.ASYM_MAX, false);
  assert.equal(codes(block('  left: "' + even.left + '"\n  right: "' + even.right + '"\n  host: bacteria')).includes('W-HDR-ASYM'), false);

  const over = uniquePair(40, 81, 83);
  const overRatio = 81 / 40;
  assert.equal(core.round2(overRatio) > core.ASYM_MAX, true);
  assert.equal(codes(block('  left: "' + over.left + '"\n  right: "' + over.right + '"\n  host: bacteria')).includes('W-HDR-ASYM'), true);

  const raw = 2.004;
  const rounded = core.round2(raw);
  assert.equal(rounded, 2.0);
  if (rounded > core.ASYM_MAX) {
    assert.fail('el valor redondeado 2,00 no debe cruzar el umbral');
  }
  assert.equal(core.round2(2.005) > core.ASYM_MAX, true);
});

test('extreme GC and homopolymers warn, and 25.0 / 75.0 / 9 A / 5 G sit on the declared integers', () => {
  const low = gcSeq(40, 9);
  assert.equal(core.round1(core.gcPercent(low)), 22.5);
  const lowRight = uniquePair(40, 40, 91).right;
  assert.equal(codes(block('  left: "' + low + '"\n  right: "' + lowRight + '"\n  host: bacteria')).includes('W-HDR-GC'), true);

  const atMin = gcSeq(40, 10);
  assert.equal(core.round1(core.gcPercent(atMin)), 25.0);
  assert.equal(core.round1(core.gcPercent(atMin)) < core.GC_MIN, false);

  const atMax = gcSeq(40, 30);
  assert.equal(core.round1(core.gcPercent(atMax)), 75.0);
  assert.equal(core.round1(core.gcPercent(atMax)) > core.GC_MAX, false);

  const high = gcSeq(40, 31);
  assert.equal(core.round1(core.gcPercent(high)), 77.5);
  assert.equal(codes(block('  left: "' + high + '"\n  right: "' + lowRight + '"\n  host: bacteria')).includes('W-HDR-GC'), true);

  const windowLow = 'AT'.repeat(10) + 'A'.repeat(50) + 'GC'.repeat(10);
  assert.equal(codes(block('  left: "' + windowLow + '"\n  right: "' + uniquePair(40, 40, 101).right + '"\n  host: bacteria')).includes('W-HDR-GC'), true);

  const at9 = BACT.left.slice(0, 15) + 'A'.repeat(9) + BACT.left.slice(24);
  const at10 = BACT.left.slice(0, 15) + 'A'.repeat(10) + BACT.left.slice(25);
  assert.equal(codes(block('  left: "' + at9 + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-HOMOPOLY'), false);
  assert.equal(codes(block('  left: "' + at10 + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-HOMOPOLY'), true);

  const gc5 = BACT.left.slice(0, 15) + 'T' + 'G'.repeat(5) + 'A' + BACT.left.slice(22);
  const gc6 = BACT.left.slice(0, 15) + 'T' + 'G'.repeat(6) + 'A' + BACT.left.slice(23);
  assert.equal(codes(block('  left: "' + gc5 + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-HOMOPOLY'), false);
  assert.equal(codes(block('  left: "' + gc6 + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-HOMOPOLY'), true);
});

test('junction microhomology and exact identity between arms warn at 12 nt and stay quiet at 11 nt', () => {
  const motif12 = BACT.left.slice(-12);
  const cargo12 = motif12 + CARGO.slice(12);
  const hit = block('  left: "' + BACT.left + '"\n  cargo: "' + cargo12 + '"\n  right: "' + BACT.right + '"\n  host: bacteria');
  assert.equal(codes(hit).includes('W-HDR-JUNCTION'), true);

  const motif11 = BACT.left.slice(-11);
  const cargo11 = motif11 + 'C' + CARGO.slice(12);
  const quiet = block('  left: "' + BACT.left + '"\n  cargo: "' + cargo11 + '"\n  right: "' + BACT.right + '"\n  host: bacteria');
  assert.equal(codes(quiet).includes('W-HDR-JUNCTION'), false);

  const shared12 = BACT.left.slice(4, 16);
  const right12 = BACT.right.slice(0, 10) + shared12 + BACT.right.slice(22);
  assert.equal(codes(block('  left: "' + BACT.left + '"\n  right: "' + right12 + '"\n  host: bacteria')).includes('W-HDR-SELF-HOMOL'), true);

  const shared11 = BACT.left.slice(4, 15);
  let right11 = BACT.right.slice(0, 10) + shared11 + 'C' + BACT.right.slice(22);
  if (right11.length !== BACT.right.length) right11 = (right11 + BACT.right).slice(0, BACT.right.length);
  const selfQuiet = codes(block('  left: "' + BACT.left + '"\n  right: "' + right11 + '"\n  host: bacteria'));
  assert.equal(selfQuiet.includes('W-HDR-SELF-HOMOL'), false);
});

test('a declared donor that does not start with left and end with right is W-HDR-DONOR-MISMATCH', () => {
  const donorOk = BACT.left + CARGO + BACT.right;
  const ok = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  right: "' + BACT.right + '"\n  donor: "' + donorOk + '"\n  host: bacteria');
  assert.equal(codes(ok).includes('W-HDR-DONOR-MISMATCH'), false);
  assert.match(core.evaluateSource(ok).diagnostics.find((item) => item.code === 'I-HDR').message, new RegExp('Longitud total del donante: ' + donorOk.length));

  const donorBad = CARGO + BACT.left + BACT.right;
  const bad = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  right: "' + BACT.right + '"\n  donor: "' + donorBad + '"\n  host: bacteria');
  assert.equal(codes(bad).includes('W-HDR-DONOR-MISMATCH'), true);

  const contained = 'GG' + BACT.left + CARGO + BACT.right + 'CC';
  const nested = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  right: "' + BACT.right + '"\n  donor: "' + contained + '"\n  host: bacteria');
  assert.equal(codes(nested).includes('W-HDR-DONOR-MISMATCH'), false);
});

test('donor without cargo, with another insert, or shorter than left+right emits W-HDR-DONOR-MISMATCH', () => {
  const noCargo = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  right: "' + BACT.right + '"\n  donor: "' + BACT.left + BACT.right + '"\n  host: bacteria');
  assert.equal(codes(noCargo).includes('W-HDR-DONOR-MISMATCH'), true);

  const other = cleanArm(24, 131);
  const wrongInsert = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  right: "' + BACT.right + '"\n  donor: "' + BACT.left + other + BACT.right + '"\n  host: bacteria');
  assert.equal(other === CARGO, false);
  assert.equal(codes(wrongInsert).includes('W-HDR-DONOR-MISMATCH'), true);

  const same = BACT.left;
  const shortSame = block('  left: "' + same + '"\n  right: "' + same + '"\n  donor: "' + same + '"\n  host: bacteria');
  assert.equal(same.length < same.length + same.length, true);
  assert.equal(codes(shortSame).includes('W-HDR-DONOR-MISMATCH'), true);

  const overlapDonor = BACT.left + BACT.right.slice(0, 10);
  assert.equal(overlapDonor.length < BACT.left.length + BACT.right.length, true);
  const shortOverlap = block('  left: "' + BACT.left + '"\n  right: "' + overlapDonor.slice(-BACT.right.length) + '"\n  donor: "' + overlapDonor + '"\n  host: bacteria');
  if (overlapDonor.slice(-BACT.right.length).length === BACT.right.length) {
    assert.equal(codes(shortOverlap).includes('W-HDR-DONOR-MISMATCH'), true);
  }

  const leftOnlyOk = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  donor: "' + BACT.left + CARGO + '"\n  host: bacteria');
  assert.equal(codes(leftOnlyOk).includes('W-HDR-DONOR-MISMATCH'), false);
  const leftOnlyBad = block('  left: "' + BACT.left + '"\n  cargo: "' + CARGO + '"\n  donor: "' + BACT.left + other + '"\n  host: bacteria');
  assert.equal(codes(leftOnlyBad).includes('W-HDR-DONOR-MISMATCH'), true);
});

test('junction identity extends past the 12 nt seed to the real shared length', () => {
  const motif16 = BACT.left.slice(-16);
  const cargo = 'ACGT' + motif16 + 'TGCA';
  assert.equal(cargo.indexOf(motif16) > 0, true);
  assert.equal(cargo.slice(0, 16) === motif16, false);
  const text = block('  left: "' + BACT.left + '"\n  cargo: "' + cargo + '"\n  right: "' + BACT.right + '"\n  host: bacteria');
  const hit = core.evaluateSource(text).diagnostics.find((item) => item.code === 'W-HDR-JUNCTION');
  assert.equal(!!hit, true);
  assert.equal(hit.junction.length >= 16, true);
  assert.match(hit.message, /16 nt|1[6-9] nt|[2-9][0-9] nt/);
});

test('HEK293T, common human lines and Spanish plurals are not the default 40 nt floor', () => {
  assert.equal(core.hostClass('HEK293T', 'hdr'), 'mammal');
  assert.equal(core.hostClass('HEK293FT', 'hdr'), 'mammal');
  assert.equal(core.hostClass('HeLa', 'hdr'), 'mammal');
  assert.equal(core.hostClass('mamíferos', 'hdr'), 'mammal');
  assert.equal(core.hostClass('plantas', 'hdr'), 'plant');
  assert.equal(core.hostClass('levaduras', 'hdr'), 'yeast');
  assert.equal(core.minArmLength(core.hostClass('HEK293T', 'hdr'), false), 300);
  assert.equal(core.minArmLength(core.hostClass('mamíferos', 'hdr'), false), 300);
  assert.equal(core.minArmLength(core.hostClass('plantas', 'hdr'), false), 300);
  assert.equal(core.minArmLength(core.hostClass('levaduras', 'hdr'), false), 40);

  const shortMam = uniquePair(40, 42, 141);
  assert.equal(codes('hdr {\n  left: "' + shortMam.left + '"\n  right: "' + shortMam.right + '"\n  host: HEK293T\n}\n').includes('W-HDR-SHORT'), true);
  assert.equal(codes('hdr {\n  left: "' + shortMam.left + '"\n  right: "' + shortMam.right + '"\n  organism: mamíferos\n}\n').includes('W-HDR-SHORT'), true);
});

test('coverage stays aligned with the engine for same-line fields, quoted decoys and a leading separator', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const arm = 'AAGTGCATATAGAGGGCATGCTTGAGCCGAGGAAAACAAA';

  const sameLine = 'homology { host: "E. coli" left: "' + arm + '" }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'HomologyArm'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'HomologyArm').status, coverage.EXECUTED);

  const decoy = 'homology { host: "x; left: AAAA" }';
  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'HomologyArm'), []);
  assert.notEqual(coverage.evaluate(decoy).inventory.find((item) => item.source === 'HomologyArm').status, coverage.EXECUTED);

  const leading = 'homology { left: + ' + arm + ' }';
  const engineLeading = diag.runDiagnostics(leading).filter((item) => item.source === 'HomologyArm');
  const coverageLeading = coverage.evaluate(leading).inventory.find((item) => item.source === 'HomologyArm');
  assert.equal(engineLeading.length > 0, coverageLeading.status === coverage.EXECUTED);
  assert.equal(engineLeading.length > 0, true);
});

test('invalid letters warn, and separators already stripped by rule 34 stay silent of W-HDR-CHARS', () => {
  const dirty = BACT.left.slice(0, 20) + 'N' + BACT.left.slice(21);
  assert.equal(codes(block('  left: "' + dirty + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-CHARS'), true);

  const spaced = BACT.left.slice(0, 20) + ' ' + BACT.left.slice(20);
  assert.equal(codes(block('  left: "' + spaced + '"\n  right: "' + BACT.right + '"\n  host: bacteria')).includes('W-HDR-CHARS'), false);
});

test('empty or separator-only catalog references stay silent and coverage does not mark EJECUTADA', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  ['homology { left: "+" }', 'hdr { right: "," }', 'knockin { left_arm: "  " }', 'recombineering { arm_5: "|" }', 'homology { }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'HomologyArm'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'HomologyArm');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });

  const reproA = 'sequence empty_ref = "   "\nhomology { left: empty_ref }\n';
  const reproB = 'sequence sep_ref = " + , | "\nhdr { right: sep_ref }\n';
  const directSep = 'knockin { left: " + , | " }\n';
  [reproA, reproB, directSep].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'HomologyArm'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'HomologyArm');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
  assert.equal(core.evaluateSource(reproB).diagnostics.some((item) => item.code === 'W-HDR-CHARS'), false);
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'HomologyArm');
  }

  const same = 'homology h1 {\n  left: "' + BACT.left + '"\n  right: "' + BACT.right + '"\n}\n';
  const next = ['homology h1', '{', '  left: "' + BACT.left + '"', '  right: "' + BACT.right + '"', '}'].join('\n');
  const blank = ['hdr', '', '{', '  left_arm: ' + BACT.left, '  right_arm: ' + BACT.right, '}'].join('\n');
  const lineComment = ['knockin k1', '// nota de HDR', '{', '  ha_left: "' + BACT.left + '"', '  ha_right: "' + BACT.right + '"', '}'].join('\n');
  const blockComment = ['recombineering', '/* nota λ-Red */', '{', '  arm_5: "' + BACT.left + '"', '  arm_3: "' + BACT.right + '"', '}'].join('\n');
  const span = ['homology frag', '/* nota', '   de HDR */', '{', '  left: "' + BACT.left + '"', '  right: "' + BACT.right + '"', '}'].join('\n');
  const tucked = 'homology h1 { left: "' + BACT.left + '" right: "' + BACT.right + '" }';
  const named = 'homology { left: ' + BACT.left + ' right: ' + BACT.right + ' }';

  [same, next, blank, lineComment, blockComment, span, tucked, named].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'I-HDR'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.deepEqual(marks.map((item) => item.startLine), fromCore.diagnostics.map((item) => item.line));
    assert.equal(marks[0].source, 'HomologyArm');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'HomologyArm');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 35);
  });
  assert.equal(core.evaluateSource(tucked).designs[0].line, 1);
  assert.equal(core.evaluateSource(span).designs[0].name, 'frag');

  const referenced = 'sequence haL = "' + BACT.left + '"\nsequence haR = "' + BACT.right + '"\nhomology {\n  left: haL\n  right: haR\n}\n';
  assert.equal(published(referenced).some((item) => item.code === 'I-HDR'), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'HomologyArm').status, coverage.EXECUTED);

  const hiddenLine = '// homology h1 { left: "' + BACT.left + '" }\n';
  const hiddenBlock = ['/*', 'homology h1 {', '  left: "' + BACT.left + '"', '}', '*/'].join('\n');
  const innerComment = 'homology h1 {\n  // left: "' + BACT.left + '"\n}\n';
  const noBrace = 'homology: cassette\nsequence gfp = "ATG"\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + BACT.left + '"\n}\n';
  const fileSeq = 'sequence gfp = "' + BACT.left + '"\n';
  const emptyBlock = 'homology h1 {\n  note: hola\n}\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, geneOnly, fileSeq, emptyBlock, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'HomologyArm').status, coverage.MISSING);
  });
});

test('examples and parts.json stay silent, and the module does not fetch', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'HomologyArm');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'HomologyArm'), []);
  ['W-HDR-SHORT', 'HomologyArm', 'homology-arm-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/homology-arm-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1073\/pnas\.120163297/);
  assert.match(file, /10\.1038\/nprot\.2013\.143/);
  assert.match(file, /10\.1038\/nbt\.3481/);
  assert.match(file, /10\.1186\/s13059-017-1164-8/);
  assert.match(file, /10\.1038\/nmeth\.3015/);
  assert.match(file, /Datsenko/);
  assert.match(file, /Ran/);
  assert.match(file, /Richardson/);
  assert.match(file, /Zhang/);
  assert.match(file, /Bae/);
  assert.match(file, /rounded > LIMITE/);
  assert.match(file, /SynBioHomologyArm/);
  assert.match(file, /normalize\('NFD'\)/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/homology-arm-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'HomologyArm');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 35);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 35 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'HomologyArm'), false);
});
