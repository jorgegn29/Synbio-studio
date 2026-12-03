/* Bench feasibility lint. Compares a construction plan with a declared bench.
   The score and the substitutions are heuristics. They are not a schedule,
   a LIMS, or a prediction that a step will succeed. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BenchCapabilityCore = api;
})(globalThis, function () {
  'use strict';

  const VERSION = 1;

  function text(value) {
    return String(value ?? '').trim();
  }

  function key(value) {
    return text(value).toLowerCase().replace(/[^a-z0-9.]+/g, '');
  }

  function number(value) {
    if (value === null || value === undefined || text(value) === '') return null;
    const parsed = Number(String(value).replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function normalizeManifest(manifest) {
    const source = manifest || {};
    const instruments = (Array.isArray(source.instruments) ? source.instruments : []).map((item) => ({
      id: text(item.id || item.name || 'instrument'),
      gradient: item.gradient === true,
      rampCPerSec: number(item.rampCPerSec),
      plateFormats: (item.plateFormats || []).map(number).filter((n) => n),
      minVolumeUl: number(item.minVolumeUl),
      maxVolumeUl: number(item.maxVolumeUl),
    }));
    const stock = (Array.isArray(source.stock) ? source.stock : []).map((item) => ({
      id: text(item.id),
      kind: text(item.kind || 'reagent'),
      quantity: number(item.quantity) || 0,
      unit: text(item.unit || 'µL'),
    }));
    const shifts = (Array.isArray(source.shifts) ? source.shifts : []).map((item) => ({
      operator: text(item.operator || 'session'),
      minutes: number(item.minutes) || 0,
    }));
    return {
      version: number(source.version) || VERSION,
      id: text(source.id || 'lab.capabilities'),
      instruments,
      incubationTemperaturesC: (source.incubationTemperaturesC || []).map(number).filter((n) => n !== null),
      stock,
      shifts,
    };
  }

  function versionToken(manifest) {
    const normalized = normalizeManifest(manifest);
    return `${normalized.id}@${normalized.version}`;
  }

  function plateFormats(manifest) {
    return [...new Set(manifest.instruments.flatMap((item) => item.plateFormats))];
  }

  function gradientTubes(min, max) {
    const step = Math.round((max - min) / 3);
    return [min, min + step, min + 2 * step, max];
  }

  function diagnostic(code, severity, message, step, fix) {
    return {
      code,
      severity,
      message,
      line: Number.isInteger(step && step.line) ? step.line : null,
      step: text(step && (step.id || step.kind)) || 'step',
      fix,
    };
  }

  function checkPlan(steps, manifest) {
    const bench = normalizeManifest(manifest);
    const plan = Array.isArray(steps) ? steps : [];
    const diagnostics = [];
    const formats = plateFormats(bench);
    const pipettes = bench.instruments.filter((item) => item.minVolumeUl !== null);
    const floor = pipettes.length ? Math.min(...pipettes.map((item) => item.minVolumeUl)) : null;
    const hasGradient = bench.instruments.some((item) => item.gradient);
    const used = new Map();
    let minutes = 0;

    for (const step of plan) {
      minutes += number(step.minutes) || 0;
      const plate = number(step.plate || step.plateFormat);
      if (plate && formats.length && !formats.includes(plate)) {
        const declared = formats.join(', ');
        diagnostics.push(diagnostic(
          'E-LAB',
          'error',
          `E-LAB: step asks for a ${plate}-well plate; the bench declares ${declared}`,
          step,
          { id: 'use-declared-plate', summary: `use a ${formats[0]}-well plate` },
        ));
      }

      const gradient = step.gradient;
      if (gradient && Number.isFinite(number(gradient.min)) && Number.isFinite(number(gradient.max)) && !hasGradient) {
        const min = number(gradient.min);
        const max = number(gradient.max);
        const tubes = gradientTubes(min, max);
        const summary = `substitute: 4 tubes at ${tubes.join('/')} °C`;
        diagnostics.push(diagnostic(
          'W-LAB',
          'warning',
          `W-LAB: ${min}–${max} °C gradient with no gradient thermocycler → ${summary}`,
          step,
          { id: 'split-gradient', summary, temperaturesC: tubes },
        ));
      }

      const volume = number(step.volumeUl);
      if (volume !== null && floor !== null && volume < floor) {
        diagnostics.push(diagnostic(
          'W-LAB',
          'warning',
          `W-LAB: ${volume} µL aliquot below the ${floor} µL pipettable minimum → intermediate dilution`,
          step,
          { id: 'intermediate-dilution', summary: `intermediate dilution so each transfer is at least ${floor} µL` },
        ));
      }

      if (step.kind === 'incubate' && number(step.temperatureC) !== null && bench.incubationTemperaturesC.length) {
        const temperature = number(step.temperatureC);
        if (!bench.incubationTemperaturesC.includes(temperature)) {
          diagnostics.push(diagnostic(
            'W-LAB',
            'warning',
            `W-LAB: incubation at ${temperature} °C is not in the declared set (${bench.incubationTemperaturesC.join(', ')} °C)`,
            step,
            { id: 'use-declared-temperature', summary: `incubate at ${bench.incubationTemperaturesC[0]} °C or add ${temperature} °C to the bench manifest` },
          ));
        }
      }

      if (text(step.enzyme)) {
        const amount = number(step.amount) ?? (volume !== null ? volume : 1);
        const id = key(step.enzyme);
        used.set(id, (used.get(id) || 0) + amount);
      }
    }

    const reagentUse = bench.stock.map((item) => {
      const amount = used.get(key(item.id)) || 0;
      return { id: item.id, used: amount, quantity: item.quantity, unit: item.unit, shortfall: Math.max(0, amount - item.quantity) };
    });
    for (const [id, amount] of used) {
      const known = bench.stock.find((item) => key(item.id) === id);
      if (!known) {
        diagnostics.push(diagnostic('W-LAB', 'warning', `W-LAB: ${id} is not in the declared stock`, { id }, {
          id: 'declare-stock', summary: `add ${id} to the bench manifest before ordering`,
        }));
      } else if (amount > known.quantity) {
        diagnostics.push(diagnostic(
          'W-LAB',
          'warning',
          `W-LAB: ${known.id} uses ${amount} ${known.unit} and the bench declares ${known.quantity} ${known.unit}`,
          { id: known.id },
          { id: 'restock', summary: `order at least ${amount - known.quantity} ${known.unit} more ${known.id}, or reduce the plan` },
        ));
      }
    }

    const session = bench.shifts.length ? Math.max(...bench.shifts.map((item) => item.minutes)) : null;
    if (session !== null && minutes > session) {
      diagnostics.push(diagnostic(
        'W-LAB',
        'warning',
        `W-LAB: sequential step time is ${minutes} min, longer than the longest declared shift (${session} min). This sum is not a schedule.`,
        { id: 'critical-path' },
        { id: 'split-session', summary: `split the plan across sessions of at most ${session} min` },
      ));
    }

    return { diagnostics, reagentUse, time: { minutes, shiftMinutes: session, exceedsShift: session !== null && minutes > session } };
  }

  function instrumentIds(manifest) {
    return normalizeManifest(manifest).instruments.map((item) => item.id);
  }

  function parseDeclaredBench(source) {
    const lines = String(source || '').split(/\r?\n/);
    let mode = null;
    const benchLines = [];
    const stepLines = [];
    lines.forEach((line, index) => {
      const start = line.match(/^\s*(bench|plan)\s*\{/i);
      if (start && !mode) {
        mode = start[1].toLowerCase();
        return;
      }
      if (!mode) return;
      if (line.includes('}')) {
        mode = null;
        return;
      }
      if (mode === 'bench') benchLines.push(line);
      else stepLines.push({ line, number: index + 1 });
    });
    if (!benchLines.length && !stepLines.length) return { manifest: null, steps: [] };

    const blob = benchLines.join('\n');
    const field = (name) => {
      const match = blob.match(new RegExp(name + '\\s*:\\s*([^\\n]+)', 'i'));
      return match ? match[1].trim() : '';
    };
    const plates = field('plates').split(/[,\s]+/).map(number).filter(Boolean);
    const temperatures = field('temperatures').split(/[,\s]+/).map(number).filter((n) => n !== null);
    const enzyme = field('enzyme').match(/([A-Za-z0-9-]+)\s+([0-9.]+)/);
    const shift = number(field('shift').split(/\s+/).pop());
    const manifest = normalizeManifest({
      version: number(field('version')) || VERSION,
      id: 'lab.capabilities',
      instruments: [{
        id: field('instrument') || 'declared-instrument',
        gradient: /^y|yes|true$/i.test(field('gradient')),
        plateFormats: plates,
        minVolumeUl: number(field('min_volume_uL')),
        maxVolumeUl: number(field('max_volume_uL')),
      }],
      incubationTemperaturesC: temperatures,
      stock: enzyme ? [{ id: enzyme[1], quantity: number(enzyme[2]), unit: 'µL' }] : [],
      shifts: shift ? [{ operator: 'session', minutes: shift }] : [],
    });
    const steps = stepLines.map(({ line, number: lineNumber }) => {
      const plate = line.match(/plate\s+(\d+)/i);
      const gradient = line.match(/gradient\s+([0-9.]+)\s*-\s*([0-9.]+)/i);
      const aliquot = line.match(/aliquot\s+([0-9.]+)\s*(?:uL|µL|ul)?(?:\s+([A-Za-z0-9-]+))?/i);
      const incubate = line.match(/incubate\s+([0-9.]+)(?:\s+([0-9.]+))?/i);
      if (plate) return { id: `plate-${lineNumber}`, kind: 'plate', plate: number(plate[1]), line: lineNumber };
      if (gradient) return { id: `gradient-${lineNumber}`, kind: 'gradient', gradient: { min: number(gradient[1]), max: number(gradient[2]) }, line: lineNumber };
      if (aliquot) return { id: `aliquot-${lineNumber}`, kind: 'aliquot', volumeUl: number(aliquot[1]), enzyme: aliquot[2] || '', line: lineNumber };
      if (incubate) return { id: `incubate-${lineNumber}`, kind: 'incubate', temperatureC: number(incubate[1]), minutes: number(incubate[2]) || 0, line: lineNumber };
      return null;
    }).filter(Boolean);
    return { manifest, steps };
  }

  return { VERSION, normalizeManifest, versionToken, checkPlan, instrumentIds, gradientTubes, parseDeclaredBench };
});
