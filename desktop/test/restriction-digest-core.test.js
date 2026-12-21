'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const core = require('../src/panels/restriction-digest-core.js');

const CDS = 'AAAACCCCTTTTGGGGAAAACCCC';
const HEALTHY = 'GAATTC' + CDS + 'GGATCC';
const INTERNAL_FWD = 'GAATTCAAAAGAATTCTTTTGGATCC';
const BSAI_REV = 'AAAAGAGACCAAAACCCCTTTTGGGG';
const SINGLE = 'GAATTC' + CDS + 'GAATTC';
const BLUNT = 'GATATC' + CDS + 'GATATC';
const BAM_BGL = 'GGATCC' + CDS + 'AGATCT';
const XBA_SPE = 'TCTAGA' + CDS + 'ACTAGT';
const CLAI_DAM = 'AAAAGATCGATAAAACCCCTTTTGGGG';
const ECORII_DCM = 'AAAACCAGGAAAACCCCTTTTGGGG';
const STUI_DCM = 'AAAAGGCCTGGAAAACCCCTTTTGGGG';

function codes(text) {
  return core.evaluateSource(text).diagnostics.map((item) => item.code);
}

function block(body, head) {
  return (head || 'digest') + ' {\n' + body + '\n}\n';
}

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  });
}

test('healthy double digest with flanking sites reports only I-DIGEST and declares the limits', () => {
  const text = block(
    '  enzymes: EcoRI, BamHI\n  insert: "' + HEALTHY + '"\n  flanking: included\n  host: "Escherichia coli"',
    'digest clone1',
  );
  const report = core.evaluateSource(text);
  assert.deepEqual(report.diagnostics.map((item) => item.code), ['I-DIGEST']);
  assert.equal(report.designs[0].insert.dna, HEALTHY);
  assert.match(report.diagnostics[0].message, /EcoRI/);
  assert.match(report.diagnostics[0].message, /BamHI/);
  assert.match(report.diagnostics[0].message, /direccional/);
  assert.match(report.diagnostics[0].message, /cortes internos 0/);
  assert.match(report.diagnostics[0].message, /REBASE/);
  assert.match(report.diagnostics[0].message, /Sambrook/);
  assert.match(report.diagnostics[0].message, /actividad estrella/);
  assert.match(report.diagnostics[0].message, /REBASE online/);
  assert.equal(core.lookupEnzyme('EcoRI').site, 'GAATTC');
  assert.equal(core.lookupEnzyme('BamHI-HF').overhang, 'GATC');

  const named = 'restriction {\n  enzyme_5: EcoRI\n  enzyme_3: BamHI\n  insert: "' + HEALTHY + '"\n  flanking: yes\n}\n';
  assert.deepEqual(codes(named), ['I-DIGEST']);
});

test('internal recognition sites warn on the forward strand and on the reverse strand of a non-palindrome', () => {
  const fwd = core.evaluateSource(block(
    '  enzymes: EcoRI, BamHI\n  insert: "' + INTERNAL_FWD + '"\n  flanking: included',
  ));
  const internal = fwd.diagnostics.filter((item) => item.code === 'W-DIGEST-INTERNAL');
  assert.equal(internal.length >= 1, true);
  assert.equal(internal.some((item) => item.enzyme === 'EcoRI' && item.position === 11), true);
  assert.match(internal.find((item) => item.position === 11).message, /posición 11/);

  const rev = core.evaluateSource(block(
    '  enzymes: BsaI\n  insert: "' + BSAI_REV + '"',
    'restriction_digest',
  ));
  const revHits = rev.diagnostics.filter((item) => item.code === 'W-DIGEST-INTERNAL');
  assert.equal(revHits.some((item) => item.enzyme === 'BsaI' && item.strand === '-'), true);
  assert.equal(core.findSites(BSAI_REV, core.lookupEnzyme('BsaI')).some((hit) => hit.strand === '-'), true);
  assert.equal(core.revComp('GGTCTC'), 'GAGACC');
});

test('single-enzyme and blunt digests warn that cloning is not directional', () => {
  const single = codes(block('  enzyme: EcoRI\n  insert: "' + SINGLE + '"\n  flanking: included'));
  assert.equal(single.includes('W-DIGEST-SINGLE'), true);
  const blunt = core.evaluateSource(block('  enzymes: EcoRV\n  insert: "' + BLUNT + '"\n  flanking: included'));
  assert.equal(blunt.diagnostics.some((item) => item.code === 'W-DIGEST-SINGLE'), true);
  assert.match(blunt.diagnostics.find((item) => item.code === 'W-DIGEST-SINGLE').message, /CIP\/rSAP/);
  const noFlank = codes(block('  enzymes: EcoRI, BamHI\n  insert: "' + CDS + '"'));
  assert.equal(noFlank.includes('W-DIGEST-NO-FLANK'), true);
});

test('isocaudomers warn that the hybrid scar cannot be recut, and incompatible ends warn', () => {
  const bam = core.evaluateSource(block(
    '  enzymes: BamHI, BglII\n  insert: "' + BAM_BGL + '"\n  flanking: included',
  ));
  assert.equal(bam.diagnostics.some((item) => item.code === 'W-DIGEST-SCAR'), true);
  assert.match(bam.diagnostics.find((item) => item.code === 'W-DIGEST-SCAR').message, /cicatriz/);

  const xba = codes(block('  enzymes: XbaI + SpeI\n  insert: "' + XBA_SPE + '"\n  flanking: included'));
  assert.equal(xba.includes('W-DIGEST-SCAR'), true);

  const mixed = codes(block('  enzymes: EcoRI, EcoRV\n  insert: "GAATTC' + CDS + 'GATATC"\n  flanking: included'));
  assert.equal(mixed.includes('W-DIGEST-COMPAT'), true);
});

test('an enzyme outside the local table warns without inventing a site', () => {
  const text = block('  enzymes: FakeI, EcoRI\n  insert: "' + HEALTHY + '"\n  flanking: included');
  const report = core.evaluateSource(text);
  assert.equal(report.diagnostics.some((item) => item.code === 'W-DIGEST-UNKNOWN'), true);
  assert.match(report.diagnostics.find((item) => item.code === 'W-DIGEST-UNKNOWN').message, /FakeI/);
  assert.match(report.diagnostics.find((item) => item.code === 'W-DIGEST-UNKNOWN').message, /No se inventa/);
  assert.equal(core.lookupEnzyme('FakeI'), null);
});

test('Dam and Dcm contexts warn on a dam+ host and stay silent on JM110', () => {
  const clai = block('  enzymes: ClaI\n  insert: "' + CLAI_DAM + '"\n  host: DH5a');
  assert.equal(codes(clai).includes('W-DIGEST-METH'), true);
  const dcm = block('  enzymes: EcoRII\n  insert: "' + ECORII_DCM + '"\n  strain: TOP10');
  assert.equal(codes(dcm).includes('W-DIGEST-METH'), true);
  const stui = block('  enzymes: StuI\n  insert: "' + STUI_DCM + '"\n  host: "BL21(DE3)"');
  assert.equal(codes(stui).includes('W-DIGEST-METH'), true);

  const silent = block('  enzymes: ClaI\n  insert: "' + CLAI_DAM + '"\n  host: JM110');
  assert.equal(codes(silent).includes('W-DIGEST-METH'), false);
  const scs = block('  enzymes: EcoRII\n  insert: "' + ECORII_DCM + '"\n  strain: scs110');
  assert.equal(codes(scs).includes('W-DIGEST-METH'), false);
  assert.equal(core.hostMethyl('JM110').dam, false);
  assert.equal(core.hostMethyl('DH5α').dam, true);
  assert.equal(core.hostMethyl('').assumed, true);

  const noContext = block('  enzymes: ClaI\n  insert: "AAAAATCGATAAAACCCCTTTTGGGG"\n  host: DH5a');
  assert.equal(codes(noContext).includes('W-DIGEST-METH'), false);
});

test('invalid letters warn, and spaces plus separators stay valid', () => {
  assert.equal(codes(block('  enzymes: EcoRI, BamHI\n  insert: "GAATTCXXXXGGATCC"\n  flanking: included')).includes('W-DIGEST-CHARS'), true);
  assert.equal(codes(block('  enzymes: EcoRI, BamHI\n  insert: "GAA TTC AAA AGG ATCC"\n  flanking: included')).includes('W-DIGEST-CHARS'), false);
});

test('coverage stays aligned with the engine for same-line fields, quoted decoys, a leading separator and empty catalog refs', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const sameLine = 'digest { host: "E. coli" enzymes: EcoRI, BamHI insert: "' + HEALTHY + '" flanking: included }';
  assert.equal(diag.runDiagnostics(sameLine).some((item) => item.source === 'RestrictionDigest'), true);
  assert.equal(coverage.evaluate(sameLine).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.EXECUTED);

  const decoy = 'digest { host: "x; enzymes: EcoRI insert: AAAA" }';
  assert.deepEqual(diag.runDiagnostics(decoy).filter((item) => item.source === 'RestrictionDigest'), []);
  assert.notEqual(coverage.evaluate(decoy).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(decoy).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.MISSING);

  const leading = 'digest { enzymes: EcoRI, BamHI insert: + ' + HEALTHY + ' flanking: included }';
  const engineLeading = diag.runDiagnostics(leading).filter((item) => item.source === 'RestrictionDigest');
  const coverageLeading = coverage.evaluate(leading).inventory.find((item) => item.source === 'RestrictionDigest');
  assert.equal(engineLeading.length > 0, coverageLeading.status === coverage.EXECUTED);
  assert.equal(engineLeading.length > 0, true);

  const emptyRef = 'sequence empty_ref = "   "\ndigest { enzymes: EcoRI insert: empty_ref }\n';
  const sepRef = 'sequence sep_ref = " + , | "\nrestriction { enzymes: BamHI fragment: sep_ref }\n';
  [emptyRef, sepRef, 'digest { enzymes: EcoRI insert: "+" }', 'cloning_digest { sequence: "," }', 'digest { }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RestrictionDigest'), [], text);
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'RestrictionDigest');
    assert.notEqual(row.status, coverage.EXECUTED, text);
    assert.equal(row.status, coverage.MISSING, text);
  });
});

test('runDiagnostics reads a brace on the next line, comments, and same-line content, and stays silent when the block is commented', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function published(text) {
    return diag.runDiagnostics(text).filter((item) => item.source === 'RestrictionDigest');
  }

  const same = 'digest d1 {\n  enzymes: EcoRI, BamHI\n  insert: "' + HEALTHY + '"\n  flanking: included\n}\n';
  const next = ['digest d1', '{', '  enzymes: EcoRI, BamHI', '  insert: "' + HEALTHY + '"', '  flanking: included', '}'].join('\n');
  const blank = ['restriction', '', '{', '  enzymes: EcoRI, BamHI', '  insert: ' + HEALTHY, '  flanking: included', '}'].join('\n');
  const lineComment = ['restriction_digest r1', '// nota de digestión', '{', '  enzymes: EcoRI, BamHI', '  insert: "' + HEALTHY + '"', '  flanking: included', '}'].join('\n');
  const blockComment = ['cloning_digest', '/* nota clásica */', '{', '  enzymes: EcoRI, BamHI', '  insert: "' + HEALTHY + '"', '  flanking: included', '}'].join('\n');
  const tucked = 'digest d1 { enzymes: EcoRI, BamHI insert: "' + HEALTHY + '" flanking: included }';

  [same, next, blank, lineComment, blockComment, tucked].forEach((text) => {
    const fromCore = core.evaluateSource(text);
    const marks = published(text);
    assert.equal(marks.some((item) => item.code === 'I-DIGEST'), true, text);
    assert.deepEqual(marks.map((item) => item.code), fromCore.diagnostics.map((item) => item.code));
    assert.deepEqual(marks.map((item) => item.message), fromCore.diagnostics.map((item) => item.message));
    assert.equal(marks[0].source, 'RestrictionDigest');
    const row = coverage.evaluate(text).inventory.find((item) => item.source === 'RestrictionDigest');
    assert.equal(row.status, coverage.EXECUTED);
    assert.equal(row.rule, 37);
  });

  const referenced = 'sequence ins = "' + HEALTHY + '"\ndigest {\n  enzymes: EcoRI, BamHI\n  insert: ins\n  flanking: included\n}\n';
  assert.equal(published(referenced).some((item) => item.code === 'I-DIGEST'), true);
  assert.equal(coverage.evaluate(referenced).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.EXECUTED);

  const hiddenLine = '// digest d1 { enzymes: EcoRI insert: "' + HEALTHY + '" }\n';
  const hiddenBlock = ['/*', 'digest d1 {', '  enzymes: EcoRI', '  insert: "' + HEALTHY + '"', '}', '*/'].join('\n');
  const innerComment = 'digest d1 {\n  // enzymes: EcoRI\n  // insert: "' + HEALTHY + '"\n}\n';
  const noBrace = 'digest: EcoRI+BamHI\nsequence gfp = "ATG"\n';
  const verifyLine = 'verify {\n  digest EcoRI+XbaI\n}\n';
  const geneOnly = 'gene GFP {\n  sequence: "' + HEALTHY + '"\n}\n';
  const fileSeq = 'sequence gfp = "' + HEALTHY + '"\n';
  [hiddenLine, hiddenBlock, innerComment, noBrace, verifyLine, geneOnly, fileSeq, ''].forEach((text) => {
    assert.deepEqual(published(text), [], text);
    assert.deepEqual(core.evaluateSource(text).diagnostics, []);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.MISSING);
  });
});

test('quoted braces, empty dna prefixes, and examples plus parts.json stay silent', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  const quoted = 'digest {\n  enzymes: EcoRI, BamHI\n  insert: "GAATTC}AAAAGGATCC"\n  flanking: included\n}\n';
  const quotedReport = core.evaluateSource(quoted);
  assert.equal(quotedReport.designs.length, 1);
  assert.equal(quotedReport.designs[0].insert.raw, 'GAATTC}AAAAGGATCC');

  ['digest { enzymes: EcoRI insert: "dna:   " }', 'digest { enzymes: EcoRI insert: "dna: + " }'].forEach((text) => {
    assert.deepEqual(core.evaluateSource(text).diagnostics, [], text);
    assert.equal(core.evaluateSource(text).designs.length, 0, text);
    assert.deepEqual(diag.runDiagnostics(text).filter((item) => item.source === 'RestrictionDigest'), [], text);
    assert.notEqual(coverage.evaluate(text).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.EXECUTED, text);
  });

  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  assert.ok(examples.length >= 8);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    const fromCore = core.evaluateSource(text).diagnostics;
    const engine = diag.runDiagnostics(text).filter((item) => item.source === 'RestrictionDigest');
    assert.deepEqual(fromCore, [], path.relative(path.join(__dirname, '../..'), file));
    assert.deepEqual(engine, [], path.relative(path.join(__dirname, '../..'), file));
  });

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.deepEqual(core.evaluateSource(parts).diagnostics, []);
  assert.deepEqual(diag.runDiagnostics(parts).filter((item) => item.source === 'RestrictionDigest'), []);
  ['W-DIGEST-INTERNAL', 'RestrictionDigest', 'restriction-digest-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  const file = fs.readFileSync(path.join(__dirname, '../src/panels/restriction-digest-core.js'), 'utf8');
  assert.equal(/fetch\s*\(/.test(file), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.match(file, /10\.1093\/nar\/gkac975/);
  assert.match(file, /10\.1093\/nar\/gkg274/);
  assert.match(file, /10\.1016\/0378-1119\(94\)90597-5/);
  assert.match(file, /Sambrook/);
  assert.match(file, /REBASE/);
  assert.match(file, /SynBioRestrictionDigest/);
  assert.match(file, /normalize\('NFD'\)/);
  assert.match(file, /rounded > LIMITE|roundedHits > 2|Math\.round/);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/restriction-digest-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'RestrictionDigest');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 37);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 32 calladas.');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'RestrictionDigest'), false);
});

test('unquoted host values with spaces stay intact across lines and on the same line', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');

  function check(text, host) {
    const report = core.evaluateSource(text);
    assert.equal(report.designs.length, 1, text);
    assert.equal(report.designs[0].host, host, text);
    assert.equal(report.designs[0].insert.dna, HEALTHY, text);
    assert.equal(diag.runDiagnostics(text).some((item) => item.source === 'RestrictionDigest'), true, text);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'RestrictionDigest').status, coverage.EXECUTED, text);
  }

  check('digest {\n  host: E. coli\n  enzymes: EcoRI, BamHI\n  insert: "' + HEALTHY + '"\n  flanking: included\n}', 'E. coli');
  check('digest {\n  host: Escherichia coli\n  enzymes: EcoRI, BamHI\n  insert: "' + HEALTHY + '"\n  flanking: included\n}', 'Escherichia coli');
  check('digest { host: E. coli enzymes: EcoRI, BamHI insert: "' + HEALTHY + '" flanking: included }', 'E. coli');
});
