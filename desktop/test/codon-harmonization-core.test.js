const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/codon-harmonization-core.js');

const LOST = ['ATG', 'TTT', 'CCG', 'AAA', 'TAA'].join('');
const CREATED = ['ATG', 'TTT', 'TTA', 'AAA', 'TAA'].join('');
const CONSERVED = ['ATG', 'TTT', 'AAA', 'TAT', 'GGT', 'CTC', 'CGG', 'TAA'].join('');

function design(sequence, extra) {
  return [
    'circuit Imported {',
    '  organism: E_coli',
    '  origin_organism: S_cerevisiae',
    `  sequence: "${sequence}"`,
    extra || '',
    '}',
  ].join('\n');
}

function site(result, codon) {
  return result.sites.find((row) => row.codon === codon && row.kind !== 'stop');
}

test('published Kazusa frequencies come from the embedded multicursor tables', () => {
  assert.equal(core.tableSource(), 'bio-multicursor-engine.js CODON_USAGE');
  assert.equal(core.publishedFrequency('E_coli', 'CTG'), 52.5);
  assert.equal(core.publishedFrequency('S. cerevisiae', 'CCG'), 5.3);
  assert.equal(core.publishedFrequency('Escherichia coli', 'TTA'), 13.7);
  assert.equal(core.resolveOrganism('E. coli K-12').key, 'E_coli');
  assert.equal(core.resolveOrganism('M_musculus'), null);
  const proline = core.relativeAdaptiveness('S_cerevisiae', 'CCG');
  const hostProline = core.relativeAdaptiveness('E_coli', 'CCG');
  assert.ok(proline <= core.RARE_MAX);
  assert.ok(hostProline >= core.COMMON_MIN);
  const leucine = core.relativeAdaptiveness('S_cerevisiae', 'TTA');
  const hostLeucine = core.relativeAdaptiveness('E_coli', 'TTA');
  assert.ok(leucine >= core.COMMON_MIN);
  assert.ok(hostLeucine <= core.RARE_MAX);
});

test('a source rare codon that is common in the host is a lost pause', () => {
  const result = core.evaluate({
    sequence: LOST,
    origin: 'S_cerevisiae',
    host: 'E_coli',
    name: 'ProPause',
  });
  const lost = result.sites.filter((row) => row.kind === 'lost');
  assert.equal(lost.length, 1);
  assert.equal(lost[0].residue, 3);
  assert.equal(lost[0].codon, 'CCG');
  assert.equal(lost[0].aa3, 'Pro');
  assert.equal(lost[0].suggestion.codon, 'CCT');
  assert.notEqual(lost[0].suggestion.codon, 'CCG');
  assert.equal(result.created, 0);
  const warning = result.diagnostics.find((item) => item.code === 'W-HARMON-LOST');
  assert.match(warning.message, /residue 3 Pro CCG/);
  assert.match(warning.message, /CCT/);
  assert.match(warning.message, /w=0\.306/);
  assert.match(warning.message, /not in the rare class/);
  assert.match(warning.message, /not rewritten/);
  assert.equal(result.sequence, LOST);
  assert.equal(Object.hasOwn(result, 'optimized'), false);
});

test('a source common codon that is rare in the host is a new pause', () => {
  const result = core.evaluate({
    sequence: CREATED,
    origin: 'S. cerevisiae',
    host: 'Escherichia coli',
    name: 'LeuPause',
  });
  const created = result.sites.filter((row) => row.kind === 'new');
  assert.equal(created.length, 1);
  assert.equal(created[0].residue, 3);
  assert.equal(created[0].codon, 'TTA');
  assert.equal(created[0].aa3, 'Leu');
  assert.equal(created[0].suggestion.codon, 'CTG');
  assert.equal(result.lost, 0);
  const warning = result.diagnostics.find((item) => item.code === 'W-HARMON-NEW');
  assert.match(warning.message, /residue 3 Leu TTA/);
  assert.match(warning.message, /CTG/);
  assert.equal(result.sequence, CREATED);
});

test('a profile that stays in the same rarity class is conserved', () => {
  const result = core.evaluate({
    sequence: CONSERVED,
    origin: 'S_cerevisiae',
    host: 'E_coli',
    name: 'Kept',
  });
  assert.equal(result.lost, 0);
  assert.equal(result.created, 0);
  assert.equal(result.ok, true);
  assert.equal(site(result, 'CTC').kind, 'conserved');
  assert.equal(site(result, 'CTC').originBand, 'rare');
  assert.equal(site(result, 'CTC').hostBand, 'rare');
  assert.equal(site(result, 'CGG').kind, 'conserved');
  assert.equal(site(result, 'TTT').kind, 'conserved');
  assert.equal(site(result, 'TTT').originBand, 'common');
  assert.equal(result.diagnostics.some((item) => item.code === 'W-HARMON-LOST' || item.code === 'W-HARMON-NEW'), false);
  const info = result.diagnostics.find((item) => item.code === 'HARMON');
  assert.match(info.message, /rarity profile is conserved/);
  assert.match(info.message, /rare codons kept/);
});

test('the same published table cannot invent a pause shift', () => {
  const result = core.evaluate({
    sequence: LOST,
    origin: 'E_coli',
    host: 'E. coli K-12',
  });
  assert.equal(result.lost, 0);
  assert.equal(result.created, 0);
  assert.match(result.summary, /published table E_coli/);
});

test('a missing table, a missing host, and a broken frame are warnings', () => {
  const unknown = core.evaluateSource([
    'origin_organism: M_musculus',
    'organism: E_coli',
    `sequence: "${LOST}"`,
  ].join('\n'));
  assert.equal(unknown.diagnostics[0].code, 'W-HARMON-TABLE');
  assert.match(unknown.diagnostics[0].message, /M_musculus/);

  const noHost = core.evaluateSource([
    'origin_organism: S_cerevisiae',
    `sequence: "${LOST}"`,
  ].join('\n'));
  assert.equal(noHost.diagnostics[0].code, 'W-HARMON-HOST');

  const noCds = core.evaluateSource([
    'origin_organism: S_cerevisiae',
    'organism: E_coli',
  ].join('\n'));
  assert.equal(noCds.diagnostics[0].code, 'W-HARMON-CDS');

  const frame = core.evaluate({
    sequence: 'ATGC',
    origin: 'S_cerevisiae',
    host: 'E_coli',
  });
  assert.ok(frame.diagnostics.some((item) => item.code === 'W-HARMON-FRAME'));
});

test('diagnostics rule 15 reports the pause and stays quiet without an origin', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const lost = diag.runDiagnostics(design(LOST)).filter((item) => item.source === 'CodonHarmon');
  assert.ok(lost.some((item) => item.code === 'W-HARMON-LOST' && item.startLine === 4 && /CCG/.test(item.message)));
  assert.equal(lost.some((item) => item.code === 'W-HARMON-NEW'), false);

  const created = diag.runDiagnostics(design(CREATED)).filter((item) => item.source === 'CodonHarmon');
  assert.ok(created.some((item) => item.code === 'W-HARMON-NEW' && /TTA/.test(item.message)));
  assert.equal(created.some((item) => item.code === 'W-HARMON-LOST'), false);

  const kept = diag.runDiagnostics(design(CONSERVED)).filter((item) => item.source === 'CodonHarmon');
  assert.ok(kept.some((item) => item.code === 'HARMON' && /conserved/.test(item.message)));
  assert.equal(kept.some((item) => item.code === 'W-HARMON-LOST' || item.code === 'W-HARMON-NEW'), false);

  const hostOnly = [
    'circuit Repressilator {',
    '  organism: E_coli',
    '  gene: LacI',
    '}',
  ].join('\n');
  assert.equal(diag.runDiagnostics(hostOnly).some((item) => item.source === 'CodonHarmon'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'CodonHarmon'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const harmonAt = html.indexOf('panels/codon-harmonization-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(harmonAt >= 0 && engineAt > harmonAt, true);
});

test('sequence name = "..." is the documented BioScript form, including egfp-guide', () => {
  const equals = [
    'circuit Imported {',
    '  organism: E_coli',
    '  origin_organism: S_cerevisiae',
    `  sequence miGen = "${LOST}"`,
    '}',
  ].join('\n');
  const parsed = core.evaluateSource(equals);
  assert.equal(parsed.cds.length, 1);
  assert.equal(parsed.cds[0].name, 'miGen');
  assert.ok(parsed.diagnostics.some((item) => item.code === 'W-HARMON-LOST' && /miGen residue 3 Pro CCG/.test(item.message)));

  const file = fs.readFileSync(path.join(__dirname, '../../examples/crispr-biosafety/designs/egfp-guide.bio'), 'utf8');
  const withOrigin = file.replace(
    'circuit EgfpGuide {',
    'circuit EgfpGuide {\n    origin_organism: S_cerevisiae\n    organism: E_coli',
  );
  const guide = core.evaluateSource(withOrigin);
  assert.equal(guide.diagnostics.some((item) => item.code === 'W-HARMON-CDS'), false);
  assert.equal(guide.cds.length, 1);
  assert.equal(guide.cds[0].name, 'target');
  assert.equal(guide.cds[0].sequence.length, 117);
  assert.equal(guide.cds[0].sequence.slice(0, 3), 'ATG');
  assert.ok(guide.diagnostics.some((item) => item.code === 'HARMON' && /target/.test(item.message)));
});

test('a short promoter sequence produces no harmonization diagnostic', () => {
  const promoter = 'TTGACA' + 'GCTA'.repeat(7) + 'G';
  assert.equal(promoter.length, 35);
  assert.notEqual(promoter.length % 3, 0);
  const source = [
    'origin_organism: S_cerevisiae',
    'organism: E_coli',
    'promoter pLac {',
    `  sequence: "${promoter}"`,
    '}',
    `sequence promoterBits = "${promoter}"`,
  ].join('\n');
  const result = core.evaluateSource(source);
  assert.equal(result.cds.length, 0);
  assert.deepEqual(result.diagnostics, []);
});

test('an origin organism inside a block comment does not activate the rule', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const source = [
    'circuit Hidden {',
    '  /*',
    '  origin_organism: S_cerevisiae',
    '  organism: E_coli',
    '  */',
    `  sequence miGen = "${LOST}"`,
    '}',
  ].join('\n');
  assert.equal(diag.runDiagnostics(source).some((item) => item.source === 'CodonHarmon'), false);
  assert.equal(core.evaluateSource(source).diagnostics.length, 0);
});

test('a CDS written before the origin line still uses that origin', () => {
  const source = [
    `sequence miGen = "${LOST}"`,
    'origin_organism: S_cerevisiae',
    'organism: E_coli',
  ].join('\n');
  const result = core.evaluateSource(source);
  assert.equal(result.diagnostics.some((item) => item.code === 'W-HARMON-TABLE'), false);
  assert.ok(result.diagnostics.some((item) => item.code === 'W-HARMON-LOST' && /S_cerevisiae/.test(item.message) && /miGen/.test(item.message)));
  assert.equal(result.diagnostics.find((item) => item.code === 'W-HARMON-LOST').line, 1);
});
