const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../src/panels/protocol-clock-core.js');

function codes(result) {
  return result.diagnostics.map((item) => item.code);
}

function byCode(result, code) {
  return result.diagnostics.filter((item) => item.code === code);
}

function protocol(lines) {
  return ['protocol {'].concat(lines, ['}']).join('\n');
}

function step(id, fields) {
  const lines = ['  step ' + id + ' {'];
  Object.keys(fields).forEach((key) => {
    if (fields[key] != null && fields[key] !== '') lines.push('    ' + key + ': ' + fields[key]);
  });
  lines.push('  }');
  return lines;
}

test('citations keep the published pulses and every cutoff says it is heuristic', () => {
  assert.equal(core.PULSES.froger, 45);
  assert.equal(core.PULSES.neb, 30);
  assert.equal(core.PULSES.nebBl21, 10);
  assert.equal(core.PULSES.hanahan2059, 90);
  assert.equal(core.PULSES.hanahan2070, 210);
  assert.equal(core.OVERNIGHT_MIN_S, 12 * 3600);
  assert.equal(core.OVERNIGHT_MAX_S, 16 * 3600);
  assert.equal(core.CHAIN_S, 4 * 3600);
  assert.equal(core.DAWN_END_S, 6 * 3600);
  assert.match(core.CITE.hanahan, /90 s/);
  assert.match(core.CITE.hanahan, /210 s/);
  assert.match(core.CITE.hanahan, /1 a 2 min|1-2 min/);
  assert.match(core.CITE.hanahan, /10\.1016\/S0022-2836\(83\)80284-8/);
  assert.match(core.CITE.froger, /45 s/);
  assert.match(core.CITE.froger, /30 min/);
  assert.match(core.CITE.froger, /10\.3791\/253/);
  assert.match(core.CITE.neb, /30 s/);
  assert.match(core.CITE.neb, /10 s/);
  assert.match(core.CITE.neb, /5 min/);
  assert.match(core.CITE.pope, /30%/);
  assert.match(core.CITE.pope, /30-60 min/);
  assert.match(core.CITE.pope, /10\.1093\/nar\/24\.3\.536/);
  assert.match(core.CITE.qiagen, /12-16 h/);
  assert.match(core.CITE.qiagen, /37°C/);
  Object.keys(core.HEURISTICS).forEach((id) => {
    assert.match(core.HEURISTICS[id], /heurístico/, id);
  });
  const file = fs.readFileSync(path.join(__dirname, '../src/panels/protocol-clock-core.js'), 'utf8');
  assert.equal(file.includes('fetch('), false);
  assert.equal(file.includes('synbio.lock'), false);
  assert.equal(file.includes('createLock'), false);
  assert.equal(file.includes('parts.json'), false);
  assert.equal(file.includes('examples/'), false);
  assert.equal(file.includes('require('), false);
});

test('a cited heat shock with ice, SOC and a pausable overnight stays inside the windows', () => {
  const report = core.evaluateSource(protocol([
    '  start: 09:00',
  ].concat(
    step('shock', { type: 'heat_shock', duration: '45 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
    step('grow', { type: 'recovery', medium: 'SOC', duration: '60 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
    step('night', { type: 'overnight', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
    step('lawn', { type: 'plate', selection: 'ampicillin', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.deepEqual(codes(report), ['I-CLOCK-PATH']);
  assert.match(byCode(report, 'I-CLOCK-PATH')[0].message, /Camino crítico/);
  assert.match(byCode(report, 'I-CLOCK-PATH')[0].message, /Manos/);
  assert.match(byCode(report, 'I-CLOCK-PATH')[0].message, /Incubación/);
  assert.equal(report.criticalSeconds, report.totalSeconds);
});

test('E-CLOCK-SHOCK is a heat shock that is not 42°C, and the cited pulses are not a 30-45 s band', () => {
  const hot = core.evaluateSource(protocol([].concat(
    step('shock', { type: 'heat_shock', duration: '45 s', temperature: '37 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.equal(byCode(hot, 'E-CLOCK-SHOCK').length, 1);
  assert.equal(byCode(hot, 'E-CLOCK-SHOCK')[0].severity, 'error');
  assert.match(byCode(hot, 'E-CLOCK-SHOCK')[0].message, /42°C/);
  assert.equal(codes(hot).includes('W-CLOCK-SHOCK'), false);

  function pulse(duration, extra) {
    return core.evaluateSource(protocol([].concat(
      extra || [],
      step('shock', Object.assign({ type: 'heat_shock', duration: duration, temperature: '42 C', pause: 'no', hands: 'yes' }, extra && extra.shock)),
      step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
    )));
  }
  assert.equal(codes(pulse('40 s')).includes('W-CLOCK-SHOCK'), true);
  assert.match(byCode(pulse('40 s'), 'W-CLOCK-SHOCK')[0].message, /no forman un intervalo de 30-45 s/);
  assert.match(byCode(pulse('40 s'), 'W-CLOCK-SHOCK')[0].message, /45 s/);
  assert.match(byCode(pulse('40 s'), 'W-CLOCK-SHOCK')[0].message, /90 s/);
  assert.match(byCode(pulse('40 s'), 'W-CLOCK-SHOCK')[0].message, /210 s/);
  ['30 s', '45 s', '90 s', '210 s', '0.75 min'].forEach((duration) => {
    assert.equal(codes(pulse(duration)).includes('W-CLOCK-SHOCK'), false, duration);
    assert.equal(codes(pulse(duration)).includes('E-CLOCK-SHOCK'), false, duration);
  });

  const ten = pulse('10 s');
  assert.match(byCode(ten, 'W-CLOCK-SHOCK')[0].message, /BL21/);
  const bl21 = core.evaluateSource(protocol([
    '  strain: BL21',
  ].concat(
    step('shock', { type: 'heat_shock', duration: '10 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.equal(codes(bl21).includes('W-CLOCK-SHOCK'), false);
  const de3 = core.evaluateSource(protocol([
    '  strain: BL21(DE3)',
  ].concat(
    step('shock', { type: 'heat_shock', duration: '10 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.match(byCode(de3, 'W-CLOCK-SHOCK')[0].message, /heurístico/);

  const wide = core.evaluateSource(protocol([
    '  tube: Falcon 2070',
  ].concat(
    step('shock', { type: 'heat_shock', duration: '90 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.match(byCode(wide, 'W-CLOCK-SHOCK')[0].message, /210 s/);
  const wideOk = core.evaluateSource(protocol([
    '  tube: Falcon 2070',
  ].concat(
    step('shock', { type: 'heat_shock', duration: '210 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.equal(codes(wideOk).includes('W-CLOCK-SHOCK'), false);
});

test('E-CLOCK-ICE is a missing posterior ice rest and W-CLOCK-ICE does not stretch 1-2 min to 5 min', () => {
  const skipped = core.evaluateSource(protocol([].concat(
    step('shock', { type: 'heat_shock', duration: '45 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('grow', { type: 'recovery', medium: 'SOC', duration: '30 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(byCode(skipped, 'E-CLOCK-ICE').length, 1);
  assert.match(byCode(skipped, 'E-CLOCK-ICE')[0].message, /1-2 min|1 a 2 min/);
  assert.match(byCode(skipped, 'E-CLOCK-ICE')[0].message, /Froger/);

  function ice(duration) {
    return core.evaluateSource(protocol([].concat(
      step('shock', { type: 'heat_shock', duration: '45 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
      step('rest', { type: 'ice_rest', duration: duration, temperature: 'ice', pause: 'no', hands: 'yes' }),
    )));
  }
  ['1 min', '2 min', '90 s', '5 min'].forEach((duration) => {
    assert.equal(codes(ice(duration)).includes('W-CLOCK-ICE'), false, duration);
    assert.equal(codes(ice(duration)).includes('E-CLOCK-ICE'), false, duration);
  });
  ['3 min', '4 min', '30 s'].forEach((duration) => {
    const report = ice(duration);
    assert.equal(codes(report).includes('W-CLOCK-ICE'), true, duration);
    assert.match(byCode(report, 'W-CLOCK-ICE')[0].message, /no se estiran/);
    assert.match(byCode(report, 'W-CLOCK-ICE')[0].message, /no publican la duración/);
  });

  const before = core.evaluateSource(protocol([].concat(
    step('chill', { type: 'ice', duration: '30 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
    step('shock', { type: 'heat_shock', duration: '90 s', temperature: '42 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  )));
  assert.equal(codes(before).includes('W-CLOCK-ICE'), false);
  assert.equal(codes(before).includes('E-CLOCK-ICE'), false);
});

test('W-CLOCK-RECOVERY separates kanamycin and chloramphenicol from a beta-lactam plate', () => {
  const kan = core.evaluateSource(protocol([].concat(
    step('lawn', { type: 'plate', selection: 'kanamycin', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(kan, 'W-CLOCK-RECOVERY')[0].message, /kanamicina/);
  assert.match(byCode(kan, 'W-CLOCK-RECOVERY')[0].message, /30%/);
  assert.equal(codes(kan).includes('I-CLOCK-AMP'), false);

  const short = core.evaluateSource(protocol([].concat(
    step('grow', { type: 'recovery', medium: 'SOC', duration: '20 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
    step('lawn', { type: 'plate', selection: 'kanamycin', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(short, 'W-CLOCK-RECOVERY')[0].message, /30-60 min/);
  const enough = core.evaluateSource(protocol([].concat(
    step('grow', { type: 'recovery', medium: 'SOC', duration: '30 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
    step('lawn', { type: 'plate', selection: 'KanR', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(codes(enough).includes('W-CLOCK-RECOVERY'), false);

  const cam = core.evaluateSource(protocol([].concat(
    step('lawn', { type: 'plate', selection: 'chloramphenicol', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(cam, 'W-CLOCK-RECOVERY')[0].message, /cloranfenicol/);
  assert.match(byCode(cam, 'W-CLOCK-RECOVERY')[0].message, /heurístico/);
  assert.match(byCode(cam, 'W-CLOCK-RECOVERY')[0].message, /Pope/);

  const amp = core.evaluateSource(protocol([].concat(
    step('lawn', { type: 'plate', selection: 'ampicillin', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(byCode(amp, 'I-CLOCK-AMP')[0].severity, 'info');
  assert.match(byCode(amp, 'I-CLOCK-AMP')[0].message, /ampicilina/);
  assert.equal(codes(amp).includes('W-CLOCK-RECOVERY'), false);
  assert.doesNotMatch(byCode(amp, 'I-CLOCK-AMP')[0].message, /satélite|satelite|lactamasa/);

  const carb = core.evaluateSource(protocol([].concat(
    step('lawn', { type: 'plate', selection: 'carbenicillin', duration: '16 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(carb, 'I-CLOCK-AMP')[0].message, /heurístico/);
  assert.equal(codes(carb).includes('W-CLOCK-RECOVERY'), false);
});

test('I-CLOCK-SOC names a recovery that is not in SOC and does not apply the twofold factor', () => {
  const report = core.evaluateSource(protocol([].concat(
    step('grow', { type: 'recovery', medium: 'LB', duration: '60 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(report, 'I-CLOCK-SOC')[0].message, /SOC/);
  assert.match(byCode(report, 'I-CLOCK-SOC')[0].message, /doble/);
  assert.match(byCode(report, 'I-CLOCK-SOC')[0].message, /no se usa aquí como corte/);
});

test('W-CLOCK-CHAIN and W-CLOCK-DAWN are the unpausable stretch, not a bench shift', () => {
  const chain = core.evaluateSource(protocol([
    '  start: 09:00',
  ].concat(step('hold', { type: 'incubate', duration: '4 h', temperature: '30 C', pause: 'no', hands: 'no' }))));
  assert.equal(byCode(chain, 'W-CLOCK-CHAIN').length, 1);
  assert.match(byCode(chain, 'W-CLOCK-CHAIN')[0].message, /heurístico/);
  assert.match(byCode(chain, 'W-CLOCK-CHAIN')[0].message, /manifiesto de banco/);
  assert.equal(codes(chain).includes('W-CLOCK-DAWN'), false);
  assert.equal(codes(chain).includes('W-CLOCK-OVERNIGHT'), false);

  const under = core.evaluateSource(protocol([].concat(
    step('hold', { type: 'incubate', duration: '239 min', temperature: '30 C', pause: 'no', hands: 'no' }),
  )));
  assert.equal(codes(under).includes('W-CLOCK-CHAIN'), false);

  const dawn = core.evaluateSource(protocol([
    '  start: 23:00',
  ].concat(step('hold', { type: 'incubate', duration: '1 h', temperature: '30 C', pause: 'no', hands: 'no' }))));
  assert.match(byCode(dawn, 'W-CLOCK-DAWN')[0].message, /00:00/);
  assert.match(byCode(dawn, 'W-CLOCK-DAWN')[0].message, /heurístico/);
  assert.equal(codes(dawn).includes('W-CLOCK-CHAIN'), false);

  const beforeSix = core.evaluateSource(protocol([
    '  start: 04:00',
  ].concat(step('hold', { type: 'incubate', duration: '119 min', temperature: '30 C', pause: 'no', hands: 'no' }))));
  assert.match(byCode(beforeSix, 'W-CLOCK-DAWN')[0].message, /05:59/);
  const atSix = core.evaluateSource(protocol([
    '  start: 04:00',
  ].concat(step('hold', { type: 'incubate', duration: '2 h', temperature: '30 C', pause: 'no', hands: 'no' }))));
  assert.equal(codes(atSix).includes('W-CLOCK-DAWN'), false);

  const pausable = core.evaluateSource(protocol([
    '  start: 22:00',
  ].concat(step('hold', { type: 'incubate', duration: '5 h', temperature: '30 C', pause: 'yes', hands: 'no' }))));
  assert.equal(codes(pausable).includes('W-CLOCK-CHAIN'), false);
  assert.equal(codes(pausable).includes('W-CLOCK-DAWN'), false);
});

test('W-CLOCK-OVERNIGHT uses the QIAGEN 12-16 h window at 37°C and does not predict a loss rate', () => {
  const long = core.evaluateSource(protocol([].concat(
    step('night', { type: 'overnight', duration: '18 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  const message = byCode(long, 'W-CLOCK-OVERNIGHT')[0].message;
  assert.match(message, /lis/);
  assert.match(message, /rendimiento/);
  assert.match(message, /plásmido|plasmido/);
  assert.match(message, /heurístico/);
  assert.match(message, /no predice/);
  assert.doesNotMatch(message, /satélite|satelite|lactamasa/);
  assert.equal(codes(long).includes('W-CLOCK-CHAIN'), false);

  const short = core.evaluateSource(protocol([].concat(
    step('night', { type: 'overnight', duration: '8 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(short, 'W-CLOCK-OVERNIGHT')[0].message, /densidad/);
  assert.match(byCode(short, 'W-CLOCK-OVERNIGHT')[0].message, /No es sobrecrecimiento/);

  ['12 h', '14 h', '16 h'].forEach((duration) => {
    const report = core.evaluateSource(protocol([].concat(
      step('night', { type: 'overnight', duration: duration, temperature: '37 C', pause: 'yes', hands: 'no' }),
    )));
    assert.equal(codes(report).includes('W-CLOCK-OVERNIGHT'), false, duration);
  });

  const cool = core.evaluateSource(protocol([].concat(
    step('night', { type: 'overnight', duration: '18 h', temperature: '30 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(byCode(cool, 'I-CLOCK-OVERNIGHT').length, 1);
  assert.equal(codes(cool).includes('W-CLOCK-OVERNIGHT'), false);

  const plate = core.evaluateSource(protocol([].concat(
    step('lawn', { type: 'plate', duration: '18 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(codes(plate).includes('W-CLOCK-OVERNIGHT'), false);
  assert.equal(codes(plate).includes('I-CLOCK-OVERNIGHT'), false);
});

test('W-CLOCK-GAP refuses a partial sum and W-CLOCK-TYPE is a temperature the step type does not have', () => {
  const gap = core.evaluateSource(protocol([].concat(
    step('mix', { type: 'incubate', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(codes(gap).includes('W-CLOCK-GAP'), true);
  assert.equal(codes(gap).includes('I-CLOCK-PATH'), false);
  assert.match(byCode(gap, 'W-CLOCK-GAP')[0].message, /suma parcial/);

  const bare = core.evaluateSource(protocol([].concat(
    step('mix', { type: 'incubate', duration: '45', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(bare, 'W-CLOCK-GAP')[0].message, /heurístico/);
  assert.equal(codes(bare).includes('I-CLOCK-PATH'), false);

  const negative = core.evaluateSource(protocol([].concat(
    step('mix', { type: 'incubate', duration: '-5 min', temperature: '37 C', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(codes(negative).includes('W-CLOCK-TYPE'), true);
  assert.equal(codes(negative).includes('W-CLOCK-GAP'), true);
  assert.equal(codes(negative).includes('I-CLOCK-PATH'), false);

  const warmIce = core.evaluateSource(protocol([].concat(
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: '25 C', pause: 'yes', hands: 'yes' }),
  )));
  assert.match(byCode(warmIce, 'W-CLOCK-TYPE')[0].message, /hielo/);
  assert.equal(codes(warmIce).includes('W-CLOCK-ICE'), false);
  assert.equal(codes(warmIce).includes('E-CLOCK-ICE'), false);

  const warmGrow = core.evaluateSource(protocol([].concat(
    step('grow', { type: 'recovery', medium: 'SOC', duration: '60 min', temperature: '42 C', pause: 'yes', hands: 'no' }),
  )));
  assert.match(byCode(warmGrow, 'W-CLOCK-TYPE')[0].message, /37°C/);
});

test('I-CLOCK-TYPE is informational for an unknown step type and I-CLOCK-HANDS does not guess', () => {
  const unknown = core.evaluateSource(protocol([].concat(
    step('amp', { type: 'pcr', duration: '2 h', temperature: '98 C', pause: 'yes', hands: 'yes' }),
  )));
  assert.equal(byCode(unknown, 'I-CLOCK-TYPE')[0].severity, 'info');
  assert.match(byCode(unknown, 'I-CLOCK-TYPE')[0].message, /no es un error/);
  assert.equal(codes(unknown).some((code) => code.startsWith('E-CLOCK-')), false);
  assert.equal(codes(unknown).includes('I-CLOCK-PATH'), true);

  const open = core.evaluateSource(protocol([].concat(
    step('wait', { type: 'plate', duration: '1 h', temperature: '37 C', pause: 'yes' }),
  )));
  assert.match(byCode(open, 'I-CLOCK-HANDS')[0].message, /No se adivina/);
  assert.match(byCode(open, 'I-CLOCK-PATH')[0].message, /Sin clasificar/);
});

test('I-CLOCK-PATH sums hands and incubation and shortens the critical path when branches run together', () => {
  const report = core.evaluateSource(protocol([].concat(
    step('a', { type: 'incubate', duration: '1 h', temperature: '37 C', pause: 'yes', hands: 'no' }),
    step('b', { type: 'incubate', duration: '2 h', temperature: '37 C', pause: 'yes', hands: 'no', after: 'a' }),
    step('c', { type: 'incubate', duration: '3 h', temperature: '37 C', pause: 'yes', hands: 'no', after: 'a' }),
    step('d', { type: 'hands', duration: '1 h', pause: 'yes', hands: 'yes', after: 'b, c' }),
  )));
  assert.equal(report.totalSeconds, 7 * 3600);
  assert.equal(report.criticalSeconds, 5 * 3600);
  assert.equal(report.incubationSeconds, 6 * 3600);
  assert.equal(report.handsSeconds, 3600);
  assert.match(byCode(report, 'I-CLOCK-PATH')[0].message, /ramas en paralelo/);
  assert.equal(codes(report).includes('W-CLOCK-GAP'), false);

  const loop = core.evaluateSource(protocol([].concat(
    step('a', { type: 'incubate', duration: '1 h', temperature: '37 C', pause: 'yes', hands: 'no', after: 'b' }),
    step('b', { type: 'incubate', duration: '1 h', temperature: '37 C', pause: 'yes', hands: 'no', after: 'a' }),
  )));
  assert.match(byCode(loop, 'W-CLOCK-GAP')[0].message, /ciclo/);
  assert.equal(codes(loop).includes('I-CLOCK-PATH'), false);
  assert.equal(loop.totalSeconds, null);
});

test('E-CLOCK-ENZYME only fires for an incompatibility the protocol declares, and only for the four enzyme classes', () => {
  function pair(enzymeStep, down, between) {
    return core.evaluateSource(protocol([].concat(
      step('cut', enzymeStep),
      between ? step('clean', between) : [],
      step('next', down),
    )));
  }
  const open = pair(
    { type: 'restriction', enzyme: 'EcoRI', duration: '1 h', temperature: '37 C', pause: 'yes', hands: 'no' },
    { type: 'ligation', enzyme: 'T4 ligase', incompatible: 'EcoRI', duration: '1 h', temperature: '16 C', pause: 'yes', hands: 'no' },
  );
  assert.equal(byCode(open, 'E-CLOCK-ENZYME').length, 1);
  assert.match(byCode(open, 'E-CLOCK-ENZYME')[0].message, /el protocolo escribe/);
  assert.match(byCode(open, 'E-CLOCK-ENZYME')[0].message, /vida media/);

  const closed = pair(
    { type: 'restriction', enzyme: 'EcoRI', duration: '1 h', temperature: '37 C', pause: 'yes', hands: 'no' },
    { type: 'ligation', enzyme: 'T4 ligase', incompatible: 'EcoRI', duration: '1 h', temperature: '16 C', pause: 'yes', hands: 'no' },
    { type: 'inactivate', duration: '20 min', temperature: '65 C', pause: 'yes', hands: 'no' },
  );
  assert.equal(codes(closed).includes('E-CLOCK-ENZYME'), false);

  [
    [{ type: 'phosphatase', enzyme: 'CIP', duration: '30 min', pause: 'yes', hands: 'no' }, { type: 'ligation', incompatible: 'phosphatase', duration: '1 h', pause: 'yes', hands: 'no' }],
    [{ type: 'dpni', enzyme: 'DpnI', duration: '1 h', pause: 'yes', hands: 'no' }, { type: 'ligation', incompatible: 'DpnI', duration: '1 h', pause: 'yes', hands: 'no' }],
    [{ type: 'ligation', enzyme: 'T4 ligase', duration: '1 h', pause: 'yes', hands: 'no' }, { type: 'restriction', enzyme: 'EcoRI', incompatible: 'ligase', duration: '1 h', pause: 'yes', hands: 'no' }],
  ].forEach((pairFields) => {
    const report = pair(pairFields[0], pairFields[1]);
    assert.equal(codes(report).includes('E-CLOCK-ENZYME'), true, pairFields[0].enzyme || pairFields[0].type);
  });

  const other = core.evaluateSource(protocol([].concat(
    step('run', { type: 'pcr', enzyme: 'Phusion', duration: '1 h', pause: 'yes', hands: 'yes' }),
    step('next', { type: 'ligation', incompatible: 'polymerase', duration: '1 h', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(byCode(other, 'I-CLOCK-ENZYME')[0].severity, 'info');
  assert.equal(codes(other).includes('E-CLOCK-ENZYME'), false);

  const silentEnzyme = core.evaluateSource(protocol([].concat(
    step('cut', { type: 'restriction', enzyme: 'EcoRI', duration: '1 h', pause: 'yes', hands: 'no' }),
    step('next', { type: 'ligation', duration: '1 h', pause: 'yes', hands: 'no' }),
  )));
  assert.equal(codes(silentEnzyme).includes('E-CLOCK-ENZYME'), false);
  assert.equal(codes(silentEnzyme).includes('I-CLOCK-ENZYME'), false);
});

test('the clock stays shut without a protocol block and does not mutate its input', () => {
  assert.equal(core.evaluateSource('circuit Plain {\n  organism: E_coli\n  reagents { protocol_date: 2026-06-01 }\n}').applicable, false);
  assert.deepEqual(core.evaluateSource('// protocol {\n//   step shock { type: heat_shock }\n').diagnostics, []);
  assert.deepEqual(core.evaluateSource('protocol {\n}\n').diagnostics, []);
  assert.equal(core.evaluateSource('protocol {\n}\n').applicable, true);
  assert.deepEqual(core.evaluate(null).diagnostics, []);
  assert.doesNotThrow(() => core.evaluate(4));

  const box = Object.freeze({
    start: '09:00',
    steps: Object.freeze([
      Object.freeze({ id: 'shock', type: 'heat_shock', duration: '45 s', temperature: '60 C', pause: 'no', hands: 'yes' }),
      Object.freeze({ id: 'rest', type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
    ]),
  });
  const report = core.evaluate(box);
  assert.equal(codes(report).includes('E-CLOCK-SHOCK'), true);
  assert.deepEqual(box, {
    start: '09:00',
    steps: [
      { id: 'shock', type: 'heat_shock', duration: '45 s', temperature: '60 C', pause: 'no', hands: 'yes' },
      { id: 'rest', type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' },
    ],
  });
});

test('diagnostics rule 27 publishes the shock and stays silent without a protocol block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const hit = diag.runDiagnostics(protocol([].concat(
    step('shock', { type: 'heat_shock', duration: '45 s', temperature: '60 C', pause: 'no', hands: 'yes' }),
    step('rest', { type: 'ice_rest', duration: '2 min', temperature: 'ice', pause: 'no', hands: 'yes' }),
  ))).filter((item) => item.source === 'ProtocolClock');
  assert.equal(hit.some((item) => item.code === 'E-CLOCK-SHOCK'), true);

  const plain = diag.runDiagnostics([
    'circuit Plain {',
    '  organism: E_coli',
    '  strain: DH5alpha',
    '  medium: M9',
    '  reagents { protocol_date: 2026-06-01 }',
    '  sequence gfp = "ATGAAACGTAAACGTAAACGTAAACGTAAACGTAAATGATAA"',
    '}',
  ].join('\n'));
  assert.equal(plain.some((item) => item.source === 'ProtocolClock'), false);

  const canvas = fs.readFileSync(path.join(__dirname, '../../examples/gui-repressilator/repressilator-canvas.bio'), 'utf8');
  assert.equal(diag.runDiagnostics(canvas).some((item) => item.source === 'ProtocolClock'), false);

  const html = fs.readFileSync(path.join(__dirname, '../src/index.html'), 'utf8');
  const coreAt = html.indexOf('panels/protocol-clock-core.js');
  const engineAt = html.indexOf('panels/bio-diagnostics-engine.js');
  assert.equal(coreAt >= 0 && engineAt > coreAt, true);

  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const quiet = coverage.evaluate(canvas);
  const row = quiet.inventory.find((item) => item.source === 'ProtocolClock');
  assert.equal(row.status, coverage.MISSING);
  assert.equal(row.rule, 27);
  assert.equal(quiet.summary, 'Sin problemas en las 3 comprobaciones ejecutadas; 23 calladas.');
  const declared = coverage.evaluate('circuit Named {\n  protocol {\n  }\n}');
  assert.equal(declared.inventory.find((item) => item.source === 'ProtocolClock').status, coverage.EXECUTED);

  const parts = fs.readFileSync(path.join(__dirname, '../../web-demo/public/webviews/parts.json'), 'utf8');
  assert.equal(diag.runDiagnostics(parts).some((item) => item.source === 'ProtocolClock'), false);
  ['E-CLOCK-SHOCK', 'ProtocolClock', 'protocol-clock-core'].forEach((token) => {
    assert.equal(parts.includes(token), false, token);
  });

  function walk(dir, out) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else if (/\.(bio|bioscript|json)$/i.test(entry.name)) out.push(full);
    });
  }
  const examples = [];
  walk(path.join(__dirname, '../../examples'), examples);
  examples.forEach((file) => {
    const text = fs.readFileSync(file, 'utf8');
    assert.equal(text.includes('E-CLOCK-SHOCK'), false, file);
    assert.equal(text.includes('ProtocolClock'), false, file);
    const markers = diag.runDiagnostics(text).filter((item) => item.source === 'ProtocolClock');
    assert.deepEqual(markers, [], file);
  });
});

test('an opening brace on the next line is the same protocol block', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const body = [
    '  step shock {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
  ];
  const same = ['protocol t {'].concat(body, ['}']).join('\n');
  const next = ['protocol t', '{'].concat(body, ['}']).join('\n');
  const indented = ['protocol t', '  {'].concat(body, ['}']).join('\n');
  const blank = ['protocol t', '', '{'].concat(body, ['}']).join('\n');
  const named = ['protocol', 't', '{'].concat(body, ['}']).join('\n');
  const inner = [
    'protocol t {',
    '  step shock',
    '  {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
    '}',
  ].join('\n');
  const both = [
    'protocol t',
    '{',
    '  step shock',
    '  {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
    '}',
  ].join('\n');

  function marks(text) {
    return diag.runDiagnostics(text)
      .filter((item) => item.source === 'ProtocolClock')
      .map((item) => item.code);
  }

  const expected = ['W-CLOCK-SHOCK', 'E-CLOCK-ICE', 'I-CLOCK-PATH', 'I-CLOCK-HANDS'];
  assert.deepEqual(marks(same), expected);
  [next, indented, blank, named, inner, both].forEach((text) => {
    assert.deepEqual(marks(text), expected);
  });

  const sameReport = core.evaluateSource(same);
  const nextReport = core.evaluateSource(next);
  assert.equal(sameReport.applicable, true);
  assert.equal(nextReport.applicable, true);
  assert.equal(sameReport.diagnostics.find((item) => item.code === 'W-CLOCK-SHOCK').line, 2);
  assert.equal(nextReport.diagnostics.find((item) => item.code === 'W-CLOCK-SHOCK').line, 3);
  assert.equal(core.evaluateSource(inner).diagnostics.find((item) => item.code === 'W-CLOCK-SHOCK').line, 2);
  assert.deepEqual(
    sameReport.diagnostics.map((item) => item.message),
    nextReport.diagnostics.map((item) => item.message),
  );

  const emptySame = core.evaluateSource('protocol {\n}\n');
  const emptyNext = core.evaluateSource('protocol t\n{\n}\n');
  assert.equal(emptySame.applicable, true);
  assert.equal(emptyNext.applicable, true);
  assert.deepEqual(emptySame.diagnostics, []);
  assert.deepEqual(emptyNext.diagnostics, []);

  const absent = 'circuit Plain {\n  organism: E_coli\n}\n';
  assert.deepEqual(marks(absent), []);
  assert.equal(core.evaluateSource(absent).applicable, false);
  assert.equal(coverage.evaluate(absent).inventory.find((item) => item.source === 'ProtocolClock').status, coverage.MISSING);
  assert.deepEqual(marks('protocol t\n'), []);
  assert.equal(coverage.evaluate('protocol t\n').inventory.find((item) => item.source === 'ProtocolClock').status, coverage.MISSING);

  const otherBlock = [
    'protocol',
    'circuit c {',
    '  step shock {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
    '}',
  ].join('\n');
  assert.deepEqual(marks(otherBlock), []);
  assert.equal(core.evaluateSource(otherBlock).applicable, false);

  assert.equal(coverage.evaluate(next).inventory.find((item) => item.source === 'ProtocolClock').status, coverage.EXECUTED);
  assert.equal(coverage.evaluate(same).inventory.find((item) => item.source === 'ProtocolClock').status, coverage.EXECUTED);
});

test('a comment between the protocol header and the brace still runs the clock', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const coverage = require('../src/panels/diagnostic-coverage-core.js');
  const tail = [
    '{',
    '  step shock {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
    '}',
  ];
  const lineComment = ['protocol t', '// nota de banco'].concat(tail).join('\n');
  const blockComment = ['protocol t', '/* nota de banco */'].concat(tail).join('\n');
  const blockSpan = ['protocol t', '/* nota', '   de banco */'].concat(tail).join('\n');
  const expected = ['W-CLOCK-SHOCK', 'E-CLOCK-ICE', 'I-CLOCK-PATH', 'I-CLOCK-HANDS'];

  function marks(text) {
    return diag.runDiagnostics(text)
      .filter((item) => item.source === 'ProtocolClock')
      .map((item) => item.code);
  }

  [lineComment, blockComment, blockSpan].forEach((text) => {
    assert.deepEqual(marks(text), expected);
    assert.equal(coverage.evaluate(text).inventory.find((item) => item.source === 'ProtocolClock').status, coverage.EXECUTED);
  });

  const hidden = [
    '// protocol t',
    '// {',
    '//   step shock { type: heat_shock duration: 35 s temperature: 42 C }',
  ].join('\n');
  assert.deepEqual(marks(hidden), []);
  assert.equal(coverage.evaluate(hidden).inventory.find((item) => item.source === 'ProtocolClock').status, coverage.MISSING);
});

test('a step written on the protocol opening-brace line is read', () => {
  const diag = require('../src/panels/bio-diagnostics-engine.js');
  const tucked = [
    'protocol t',
    '{ step shock {',
    '    type: heat_shock',
    '    duration: 35 s',
    '    temperature: 42 C',
    '  }',
    '}',
  ].join('\n');
  const marks = diag.runDiagnostics(tucked)
    .filter((item) => item.source === 'ProtocolClock')
    .map((item) => item.code);
  assert.deepEqual(marks, ['W-CLOCK-SHOCK', 'E-CLOCK-ICE', 'I-CLOCK-PATH', 'I-CLOCK-HANDS']);
  const report = core.evaluateSource(tucked);
  assert.equal(report.applicable, true);
  assert.equal(report.steps.length, 1);
  assert.equal(report.steps[0].id, 'shock');
  assert.equal(report.diagnostics.find((item) => item.code === 'W-CLOCK-SHOCK').line, 2);
});
