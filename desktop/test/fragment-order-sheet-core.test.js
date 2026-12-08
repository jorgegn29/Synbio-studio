const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/fragment-order-sheet-core.js');
const partition = require('../src/panels/synthesis-partition-core.js');
const providers = require('../src/panels/synth-providers.js');
const repro = require('../src/panels/repro-lockfile-core.js');
const sbol = require('../src/panels/sbol-export.js');
const diag = require('../src/panels/bio-diagnostics-engine.js');

function background(length, seed) {
  const bases = ['A', 'C', 'G', 'T'];
  let x = seed >>> 0;
  let out = '';
  let guard = 0;
  while (out.length < length && guard < length * 40) {
    guard += 1;
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    const base = bases[(x >>> 16) & 3];
    if (out.length >= 5 && out.slice(-5) === base.repeat(5)) continue;
    out += base;
  }
  if (out.length < length) throw new Error(`background generator stalled at seed ${seed}`);
  return out;
}

function splice(sequence, at, insert) {
  return sequence.slice(0, at) + insert + sequence.slice(at + insert.length);
}

function feasible(length, seed) {
  for (let n = seed; n < seed + 40; n += 1) {
    const candidate = background(length, n);
    if (providers.analyzeComplexity(candidate).feasible) return candidate;
  }
  throw new Error(`no feasible ${length} bp sequence from seed ${seed}`);
}

function tablePrice(sequence, quote) {
  const len = sequence.length;
  const complex = providers.analyzeComplexity(sequence).score < 60;
  const pricing = providers.PRICING;
  if (quote.provider === 'IDT' && quote.product === 'eBlocks') {
    return (len * pricing.idt.eBlocks.price).toFixed(2);
  }
  if (quote.provider === 'IDT') {
    const tier = pricing.idt.gBlocks.tiers.find((item) => len <= item.max);
    let price = len * tier.price;
    if (complex) price *= pricing.idt.gBlocks.complexSurcharge;
    return price.toFixed(2);
  }
  if (quote.product === 'Gene Fragment') {
    return (len * pricing.twist.fragments.price).toFixed(2);
  }
  if (quote.provider.includes('Twist')) {
    let price = len * pricing.twist.genes.price;
    if (complex) price *= pricing.twist.genes.complexSurcharge;
    return price.toFixed(2);
  }
  const tier = pricing.genscript.genes.tiers.find((item) => len <= item.max);
  let price = len * tier.price;
  if (complex) price *= pricing.genscript.genes.complexSurcharge;
  return price.toFixed(2);
}

function rowsOf(csv) {
  const lines = csv.split('\n').filter((line) => line && !line.startsWith('#'));
  const header = lines[0].split(',');
  return lines.slice(1).map((line) => {
    const cells = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted && ch === '"' && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') quoted = !quoted;
      else if (ch === ',' && !quoted) {
        cells.push(current);
        current = '';
      } else current += ch;
    }
    cells.push(current);
    return Object.fromEntries(header.map((key, index) => [key, cells[index]]));
  });
}

function lockedCurrent(plan) {
  return {
    design: { name: 'order-demo', parts: [{ id: 'construct', role: 'dna', sequence: plan.fragments.map((item) => item.sequence).join('') }] },
    simulation: {
      algorithm: 'ode',
      seed: 1,
      simEngine: '1',
      stochasticEngine: '1',
      parameters: { k_txn: 0.5 },
    },
    partition: plan,
  };
}

test('an order sheet lists every fragment, its overhangs, and a lock header', () => {
  const sequence = feasible(2200, 21);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(plan.ok, true);
  assert.ok(plan.fragments.length >= 2);
  const current = lockedCurrent(plan);
  const lock = repro.createLock(current);
  const dbtl = require('../src/panels/dbtl-git-core.js');
  const trailers = dbtl.buildTrailers('build', {
    circuit: 'order-demo',
    synthPartition: plan.versionToken,
    repro: repro.versionToken(lock),
  });
  const sheet = core.build({ partition: plan, lock, current, trailers, sequence });
  assert.equal(sheet.valid, true);
  assert.equal(sheet.rows.length, plan.fragments.length);
  assert.match(sheet.csv, new RegExp(`# synbio\\.lock: ${lock.signature}`));
  assert.match(sheet.csv, new RegExp(`# DBTL-SynthPartition: ${plan.versionToken}`));
  assert.match(sheet.csv, /# DBTL-Repro: synbio\.lock@/);
  assert.match(sheet.csv, /# order_valid: yes/);
  assert.match(sheet.junctionMap, /fragment_1 → fragment_2/);
  assert.match(sheet.junctionMap, /unique/);

  const rows = rowsOf(sheet.csv);
  rows.forEach((row, index) => {
    const fragment = plan.fragments[index];
    assert.equal(row.id, `fragment_${fragment.index}`);
    assert.equal(Number(row.length_bp), fragment.length);
    assert.equal(row.sequence, fragment.sequence);
    assert.equal(row.sequence_hash, repro.sequenceHash(fragment.sequence));
    assert.equal(row.gc, String(fragment.complexity.gc));
    assert.equal(Number(row.complexity_score), fragment.complexity.score);
    assert.equal(row.provider, fragment.quote.provider);
    assert.equal(row.price_usd, fragment.quote.price);
    assert.equal(row.price_usd, tablePrice(fragment.sequence, fragment.quote));
  });

  const overlap = plan.overlap;
  for (let i = 1; i < plan.fragments.length; i += 1) {
    const entry = plan.fragments[i].sequence.slice(0, overlap);
    const exit = plan.fragments[i - 1].sequence.slice(-overlap);
    assert.equal(rows[i].entry_overhang, entry);
    assert.equal(rows[i - 1].exit_overhang, exit);
    assert.equal(entry, exit);
    assert.match(sheet.junctionMap, new RegExp(`fragment_${plan.fragments[i - 1].index} → fragment_${plan.fragments[i].index}[\\s\\S]*${entry}`));
  }
  assert.equal(rows[0].entry_overhang, '');
  assert.equal(rows[rows.length - 1].exit_overhang, '');

  assert.equal(sheet.sbol.length, plan.fragments.length);
  sheet.sbol.forEach((doc, index) => {
    assert.equal(doc.withheld, false);
    assert.equal(doc.review.proceed, true);
    assert.equal(sbol.validateSBOL(doc.content).valid, true);
    assert.match(doc.content, /<sbol:Component/);
    assert.equal(doc.content.includes(plan.fragments[index].sequence), true);
  });
  assert.equal(sheet.diagnostics.some((item) => item.code.startsWith('E-ORD')), false);
});

test('a withheld SBOL export makes the order sheet invalid', () => {
  const sequence = feasible(900, 21);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'twist' });
  assert.equal(plan.ok, true);
  const current = lockedCurrent(plan);
  const lock = repro.createLock(current);
  const drifted = {
    ...current,
    simulation: { ...current.simulation, simEngine: '9' },
  };
  const sheet = core.build({ partition: plan, lock, current: drifted, sequence });
  assert.equal(sheet.valid, false);
  assert.match(sheet.csv, /# order_valid: no/);
  assert.match(sheet.csv, /E-ORD-REPRO/);
  assert.match(sheet.csv, new RegExp(lock.signature));
  const error = sheet.diagnostics.find((item) => item.code === 'E-ORD-REPRO');
  assert.ok(error);
  assert.equal(error.severity, 'error');
  assert.match(error.message, /not valid/);
  assert.match(error.message, /E-REPRO/);
  assert.ok(sheet.sbol.length >= 1);
  sheet.sbol.forEach((doc) => {
    assert.equal(doc.withheld, true);
    assert.equal(doc.review.proceed, false);
    assert.match(doc.content, /withheld this sbol export/);
    assert.equal(doc.content.includes('<sbol:Component'), false);
  });
});

test('a junction the screen marks as repeated is W-ORD-JUNCTION', () => {
  const motif = 'ATGCTAGCGTACGATCCGGAATTCCAGGTCTAGCATGCTA';
  assert.equal(motif.length, 40);
  let sequence = feasible(1100, 4);
  sequence = splice(sequence, 360, motif);
  sequence = splice(sequence, 760, motif);
  const fragments = [
    { index: 1, start: 0, end: 400, sequence: sequence.slice(0, 400) },
    { index: 2, start: 360, end: 800, sequence: sequence.slice(360, 800) },
    { index: 3, start: 760, end: sequence.length, sequence: sequence.slice(760) },
  ].map((fragment) => ({ ...fragment, length: fragment.sequence.length }));
  const sheet = core.build({
    partition: {
      ok: true,
      recommended: true,
      method: 'gibson',
      overlap: 40,
      provider: 'any',
      fragments,
      versionToken: 'synth-partition@1:abcdef01',
    },
    sequence,
  });
  const warning = sheet.diagnostics.find((item) => item.code === 'W-ORD-JUNCTION');
  assert.ok(warning, sheet.diagnostics.map((item) => item.message).join('\n'));
  assert.equal(warning.severity, 'warning');
  assert.match(warning.message, /not unique/);
  assert.match(sheet.junctionMap, /not unique/);
  assert.match(sheet.junctionMap, /fragment_1 → fragment_2/);
  assert.match(sheet.junctionMap, /fragment_2 → fragment_3/);
  assert.equal(sheet.diagnostics.some((item) => item.code === 'E-ORD-REPRO'), false);
});

test('prices come from the existing PRICING tables and a dear quote is W-ORD-PRICE', () => {
  const sequence = feasible(900, 21);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'genscript' });
  assert.equal(plan.ok, true);
  assert.ok(plan.fragments.length >= 1);
  const sheet = core.build({ partition: plan, sequence });
  const rows = rowsOf(sheet.csv);
  rows.forEach((row, index) => {
    const fragment = plan.fragments[index];
    const priced = providers.estimatePricing(fragment.sequence);
    const quote = priced.quotes.find((item) => item.provider === row.provider && item.product === row.product);
    assert.ok(quote);
    assert.equal(row.price_usd, quote.price);
    assert.equal(row.price_usd, tablePrice(fragment.sequence, quote));
    assert.match(row.provider, /GenScript/);
  });
  const warning = sheet.diagnostics.find((item) => item.code === 'W-ORD-PRICE');
  assert.ok(warning, sheet.diagnostics.map((item) => item.message).join('\n'));
  assert.match(warning.message, /complex surcharge/);
  const cheapest = providers.estimatePricing(plan.fragments[0].sequence).quotes[0];
  const chosen = Number(rows[0].price_usd);
  assert.ok(chosen > Number(cheapest.price) * providers.PRICING.idt.gBlocks.complexSurcharge);
});

test('a fragment within one overlap of the provider maximum is W-ORD-LENGTH', () => {
  const maxLen = providers.PRICING.twist.fragments.maxLen;
  const overlap = 40;
  const sequence = feasible(maxLen - 20, 21);
  assert.ok(maxLen - sequence.length <= overlap);
  const plan = partition.plan({ sequence, method: 'gibson', provider: 'twist', overlap });
  assert.equal(plan.ok, true);
  assert.equal(plan.fragments.length, 1);
  const sheet = core.build({ partition: plan, sequence });
  const warning = sheet.diagnostics.find((item) => item.code === 'W-ORD-LENGTH');
  assert.ok(warning, sheet.diagnostics.map((item) => item.message).join('\n'));
  assert.match(warning.message, new RegExp(`${sequence.length} bp`));
  assert.match(warning.message, new RegExp(`${maxLen} bp`));
  assert.equal(sheet.valid, true);
});

test('no valid partition blocks the order sheet', () => {
  const sheet = core.build({ sequence: '', method: 'gibson' });
  assert.equal(sheet.valid, false);
  assert.equal(sheet.rows.length, 0);
  assert.match(sheet.csv, /# order_valid: no/);
  const error = sheet.diagnostics.find((item) => item.code === 'E-ORD-PARTITION');
  assert.ok(error);
  assert.match(error.message, /no valid partition/);
  assert.match(error.message, /not valid/);
});

test('a fragment no provider accepts is E-ORD-PROVIDER', () => {
  const sequence = 'ATGC'.repeat(20);
  assert.equal(sequence.length, 80);
  assert.equal(providers.estimatePricing(sequence).quotes.length, 0);
  const sheet = core.build({
    partition: {
      ok: true,
      recommended: true,
      method: 'gibson',
      overlap: 4,
      provider: 'any',
      fragments: [{ index: 1, start: 0, end: 80, length: 80, sequence }],
      versionToken: 'synth-partition@1:00000000',
    },
    sequence,
  });
  assert.equal(sheet.valid, false);
  const error = sheet.diagnostics.find((item) => item.code === 'E-ORD-PROVIDER');
  assert.ok(error);
  assert.match(error.message, /fragment_1/);
  assert.match(error.message, /not valid/);
  assert.equal(rowsOf(sheet.csv)[0].provider, '');
});

test('diagnostics rule 11 reports the order sheet for a synthesis block', () => {
  const sequence = feasible(480, 21);
  const source = [
    'synthesis {',
    '  method: gibson',
    '  provider: twist',
    `  sequence: ${sequence}`,
    '}',
  ].join('\n');
  const sheet = core.evaluateSource(source);
  assert.equal(sheet.valid, true);
  assert.ok(sheet.rows.length >= 1);
  const markers = diag.runDiagnostics(source).filter((item) => item.source === 'FragmentOrder');
  assert.ok(markers.some((item) => item.code === 'ORD'));
  assert.ok(markers.every((item) => item.source === 'FragmentOrder'));
  assert.equal(diag.runDiagnostics('sequence gfp ATGCGTAA').some((item) => item.source === 'FragmentOrder'), false);
});

test('the cost pane and the export manager expose the order sheet', () => {
  const root = path.join(__dirname, '..', 'src');
  const cost = fs.readFileSync(path.join(root, 'panels', 'compiler-outputs-engine.js'), 'utf8');
  const tools = fs.readFileSync(path.join(root, 'panels', 'tool-panels-ext.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(cost, /Hoja de pedido/);
  assert.match(cost, /FragmentOrderSheet/);
  assert.match(tools, /Hoja de pedido/);
  assert.match(html, /fragment-order-sheet-core\.js/);
});
