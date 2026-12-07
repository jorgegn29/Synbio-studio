/* Context in which a part was characterized, and how far a design moves from it.
   Confidence is a heuristic over five axes. It is not a measured prediction. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ContextPassportCore = api;
})(globalThis, function () {
  'use strict';

  const FIELDS = ['host', 'medium', 'temperatureC', 'origin', 'copyNumber', 'instrument', 'dbtl'];
  const AXES = ['host', 'medium', 'temperature', 'copyNumber', 'instrument'];
  const TEMPERATURE_WARN_C = 5;
  const CODE = 'W-CTX';

  function hostCore() {
    if (typeof require === 'function') {
      try { return require('./host-circuit-core'); } catch (_) { /* classic browser script */ }
    }
    return globalThis.HostCircuitCore || null;
  }

  function text(value) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  function key(value) {
    return text(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function hostOf(value) {
    if (value && typeof value === 'object') return { name: text(value.name || value.organism || ''), category: text(value.category || '') };
    return { name: text(value), category: '' };
  }

  function familyOf(value) {
    const host = hostOf(value);
    const core = hostCore();
    if (!core || !host.name) return 'unknown';
    return core.profile(host).family || 'unknown';
  }

  function copyNumberOf(value) {
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
    const named = { low: 5, medium: 20, high: 100 }[key(value)];
    return named || null;
  }

  function hasPassport(passport) {
    return !!(passport && (passport.host || passport.medium || Number.isFinite(passport.temperatureC) || passport.instrument || passport.copyNumber || passport.origin));
  }

  function formatContext(ctx) {
    const host = hostOf(ctx && ctx.host).name || 'unspecified host';
    const medium = text(ctx && ctx.medium) || 'unspecified medium';
    const temperature = Number.isFinite(ctx && ctx.temperatureC) ? `${ctx.temperatureC} °C` : 'unspecified °C';
    return `${host} / ${medium} / ${temperature}`;
  }

  function listAxes(axes) {
    if (axes.length < 2) return axes.join('');
    return `${axes.slice(0, -1).join(', ')} and ${axes[axes.length - 1]}`;
  }

  function distances(passport, target) {
    const out = { host: 0, medium: 0, temperature: 0, copyNumber: 0, instrument: 0 };
    const axes = [];
    const fromHost = hostOf(passport.host);
    const toHost = hostOf(target.host);
    if (fromHost.name && toHost.name && key(fromHost.name) !== key(toHost.name)) {
      const fromFamily = familyOf(fromHost);
      const toFamily = familyOf(toHost);
      out.host = fromFamily !== 'unknown' && fromFamily === toFamily ? 0.45 : 1;
      axes.push('host');
    }
    if (text(passport.medium) && text(target.medium) && key(passport.medium) !== key(target.medium)) {
      out.medium = 1;
      axes.push('medium');
    }
    if (Number.isFinite(passport.temperatureC) && Number.isFinite(target.temperatureC)) {
      const delta = Math.abs(passport.temperatureC - target.temperatureC);
      out.temperature = Math.min(1, delta / 20);
      if (delta > TEMPERATURE_WARN_C) axes.push('temperature');
    }
    const fromCopy = copyNumberOf(passport.copyNumber);
    const toCopy = copyNumberOf(target.copyNumber);
    if (fromCopy && toCopy) {
      const ratio = Math.max(fromCopy, toCopy) / Math.min(fromCopy, toCopy);
      if (ratio >= 2) {
        out.copyNumber = Math.min(1, Math.log2(ratio) / 2);
        axes.push('copyNumber');
      }
    }
    if (text(passport.instrument) && text(target.instrument) && key(passport.instrument) !== key(target.instrument)) {
      out.instrument = 1;
      axes.push('instrument');
    }
    const benchList = Array.isArray(target.benchInstruments) ? target.benchInstruments : [];
    if (text(passport.instrument) && benchList.length && !axes.includes('instrument')) {
      const present = benchList.some((item) => key(item && item.id ? item.id : item) === key(passport.instrument));
      if (!present) {
        out.instrument = 1;
        axes.push('instrument');
      }
    }
    return { distances: out, axes };
  }

  function scoreOf(distances) {
    const total = AXES.reduce((sum, axis) => sum + distances[axis], 0);
    return Math.max(0, Math.min(1, 1 - total / AXES.length));
  }

  function checkDesign(parts, targetContext) {
    const target = targetContext || {};
    const rows = (Array.isArray(parts) ? parts : []).map((part) => {
      const name = text(part && (part.name || part.id)) || 'part';
      const source = part && part.passport ? part.passport : null;
      if (!hasPassport(source)) {
        return {
          name,
          score: 0,
          axes: [],
          diagnostic: {
            code: CODE,
            severity: 'info',
            message: `${name}: uncharacterized context`,
            axes: [],
            part: name,
          },
        };
      }
      const measured = distances(source, target);
      const score = scoreOf(measured.distances);
      const diagnostic = measured.axes.length ? {
        code: CODE,
        severity: 'warning',
        message: `${name} characterized in ${formatContext(source)}; design targets ${formatContext(target)}: ${listAxes(measured.axes)} extrapolated`,
        axes: measured.axes,
        part: name,
      } : null;
      return { name, score, axes: measured.axes, diagnostic, calibrationDiagnostics: calibrationDiagnostics(name, source, target) };
    });
    const diagnostics = rows.flatMap((row) => [row.diagnostic, ...(row.calibrationDiagnostics || [])].filter(Boolean));
    const score = rows.length ? rows.reduce((sum, row) => sum + row.score, 0) / rows.length : 1;
    return { diagnostics, parts: rows, score };
  }

  function toProv(passport) {
    const source = passport || {};
    const host = hostOf(source.host).name;
    const derived = source.dbtl && source.dbtl.commit
      ? `git:${source.dbtl.commit}`
      : (source.dbtl && source.dbtl.tag ? String(source.dbtl.tag) : null);
    const activity = {
      type: 'prov:Activity',
      label: `characterized in ${formatContext(source)}`,
      host,
      medium: text(source.medium),
      temperatureC: Number.isFinite(source.temperatureC) ? source.temperatureC : null,
      origin: text(source.origin),
      copyNumber: source.copyNumber ?? null,
      instrument: text(source.instrument),
    };
    if (source.calibration) {
      const calibration = source.calibration;
      activity.calibration = {
        channel: text(calibration.channel),
        unit: text(calibration.unit),
        instrument: text(calibration.instrument),
        gain: calibration.gain ?? null,
        lot: text(calibration.lot),
        calibratedOn: text(calibration.calibratedOn),
        factor: Number.isFinite(calibration.factor) ? calibration.factor : null,
        factorSe: Number.isFinite(calibration.factorSe) ? calibration.factorSe : null,
        reliable: calibration.reliable === true,
      };
    }
    if (source.readout && Number.isFinite(source.readout.absolute)) {
      activity.readout = {
        absolute: source.readout.absolute,
        se: Number.isFinite(source.readout.se) ? source.readout.se : null,
        unit: text(source.readout.unit),
        perCell: Number.isFinite(source.readout.perCell) ? source.readout.perCell : null,
        perCellUnit: text(source.readout.perCellUnit),
      };
    }
    return { wasDerivedFrom: derived, wasGeneratedBy: activity };
  }

  function sameCalibrationField(a, b) {
    if (a == null || a === '' || b == null || b === '') return true;
    const na = Number(a);
    const nb = Number(b);
    if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
    return text(a).toLowerCase() === text(b).toLowerCase();
  }

  function calibrationDiagnostics(name, source, target) {
    const from = source && source.calibration;
    const to = target && target.calibration;
    if (!from || !to) return [];
    const out = [];
    const differ = (field, label) => {
      if (sameCalibrationField(from[field], to[field])) return;
      out.push({
        code: 'W-CAL',
        severity: 'warning',
        message: `${name}: calibration ${label} ${from[field]} differs from design ${label} ${to[field]}`,
        axes: ['calibration'],
        part: name,
      });
    };
    differ('gain', 'gain');
    differ('unit', 'unit');
    differ('lot', 'lot');
    differ('instrument', 'reader');
    if (from.reliable === false) {
      out.push({
        code: 'W-CAL',
        severity: 'info',
        message: `${name}: characterization calibration is not reliable`,
        axes: ['calibration'],
        part: name,
      });
    }
    return out;
  }

  return { FIELDS, AXES, TEMPERATURE_WARN_C, CODE, checkDesign, toProv, hasPassport };
});
