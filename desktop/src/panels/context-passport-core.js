/* Context in which a part was characterized, and how far a design moves from it.
   Confidence is a heuristic over five axes. It is not a measured prediction.
   Absolute calibrations travel with the passport. E-CAL-MISMATCH means those
   MEFL or nM values must not be mixed. W-CAL stays the softer reliability note. */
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
  const CAL_MISMATCH = 'E-CAL-MISMATCH';
  const CAL_WARNING = 'W-CAL';
  const FACTOR_REL_TOL = 1e-6;

  function hostCore() {
    if (typeof require === 'function') {
      try { return require('./host-circuit-core'); } catch (_) { /* classic browser script */ }
    }
    return globalThis.HostCircuitCore || null;
  }

  function unitsCore() {
    if (typeof require === 'function') {
      try { return require('./absolute-units-core'); } catch (_) { /* classic browser script */ }
    }
    return globalThis.AbsoluteUnitsCore || null;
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
          passport: source,
          calibration: calibrationOf(source),
          calibrationSummary: formatCalibration(source),
          diagnostic: {
            code: CODE,
            severity: 'info',
            message: `${name}: uncharacterized context`,
            axes: [],
            part: name,
          },
          calibrationDiagnostics: calibrationDiagnostics(name, source, target),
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
      return {
        name,
        score,
        axes: measured.axes,
        passport: source,
        calibration: calibrationOf(source),
        calibrationSummary: formatCalibration(source),
        diagnostic,
        calibrationDiagnostics: calibrationDiagnostics(name, source, target),
      };
    });
    const diagnostics = rows.flatMap((row) => [row.diagnostic, ...(row.calibrationDiagnostics || [])].filter(Boolean))
      .concat(crossCalibrationDiagnostics(rows));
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
    const summary = formatCalibration(source);
    if (summary) {
      activity.calibrationSummary = summary;
      activity.label = `${activity.label}; ${summary}`;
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

  function calibrationOf(passport) {
    const record = passport && passport.calibration;
    return record && typeof record === 'object' ? record : null;
  }

  function firstText(...values) {
    for (const value of values) {
      const token = text(value);
      if (token) return token;
    }
    return '';
  }

  function firstFinite(...values) {
    for (const value of values) {
      const n = Number(value);
      if (Number.isFinite(n)) return n;
    }
    return null;
  }

  function formatNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    const abs = Math.abs(n);
    if (abs !== 0 && (abs < 1e-3 || abs >= 1e6)) return n.toExponential(4);
    return String(Math.round(n * 1e8) / 1e8);
  }

  function formatCalibration(passport) {
    const source = passport || {};
    const calibration = calibrationOf(source);
    const readout = source.readout && typeof source.readout === 'object' ? source.readout : null;
    if (!calibration && !(readout && Number.isFinite(Number(readout.absolute)))) return '';
    const unit = text(calibration && calibration.unit) || text(readout && readout.unit);
    const bits = [];
    if (unit) bits.push(`unit ${unit}`);
    if (calibration && Number.isFinite(Number(calibration.factor))) bits.push(`factor ${formatNumber(calibration.factor)}`);
    if (calibration && Number.isFinite(Number(calibration.factorSe))) bits.push(`factor SE ${formatNumber(calibration.factorSe)}`);
    if (calibration && calibration.gain != null && calibration.gain !== '') bits.push(`gain ${calibration.gain}`);
    if (calibration && text(calibration.lot)) bits.push(`lot ${text(calibration.lot)}`);
    if (calibration && text(calibration.instrument)) bits.push(`reader ${text(calibration.instrument)}`);
    if (calibration && text(calibration.calibratedOn)) bits.push(`calibrated ${text(calibration.calibratedOn)}`);
    if (readout && Number.isFinite(Number(readout.absolute))) {
      const readoutUnit = text(readout.unit) || unit;
      bits.push(`readout ${formatNumber(readout.absolute)}${readoutUnit ? ` ${readoutUnit}` : ''}`);
    }
    return bits.join('; ');
  }

  function decorate(diagnostic, source) {
    if (!diagnostic) return null;
    const summary = formatCalibration(source);
    if (!summary) return diagnostic;
    return { ...diagnostic, message: `${diagnostic.message} [${summary}]` };
  }

  function factorsDiffer(a, b) {
    if (a == null || a === '' || b == null || b === '') return false;
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isFinite(na) || !Number.isFinite(nb)) return text(a).toLowerCase() !== text(b).toLowerCase();
    const scale = Math.max(Math.abs(na), Math.abs(nb), 1);
    return Math.abs(na - nb) > FACTOR_REL_TOL * scale;
  }

  function mismatchReasons(from, to) {
    const reasons = [];
    const push = (field, label) => {
      if (field === 'factor') {
        if (factorsDiffer(from.factor, to.factor)) reasons.push(`factor ${from.factor} differs from factor ${to.factor}`);
        return;
      }
      if (!sameCalibrationField(from[field], to[field])) {
        reasons.push(`${label} ${from[field]} differs from ${label} ${to[field]}`);
      }
    };
    push('gain', 'gain');
    push('unit', 'unit');
    push('lot', 'lot');
    push('instrument', 'reader');
    push('factor', 'factor');
    return reasons;
  }

  function mismatchDiagnostic(name, other, reasons, source) {
    return decorate({
      code: CAL_MISMATCH,
      severity: 'error',
      message: `${name}: absolute values are not comparable with ${other}: ${reasons.join('; ')}`,
      axes: ['calibration'],
      part: name,
    }, source);
  }

  function channelFor(record) {
    const channel = text(record && record.channel).toLowerCase();
    if (channel === 'fluorescence' || channel === 'absorbance') return channel;
    const unit = text(record && record.unit).toLowerCase();
    if (/particle|absorb|od600|\bod\b|colony|turbid/.test(unit)) return 'absorbance';
    if (/mefl|\bnm\b|rfu|fluoresc/.test(unit)) return 'fluorescence';
    return channel;
  }

  function assayFor(source, target) {
    const assayedOn = firstText(
      source && source.assayedOn,
      source && source.assayDate,
      target && target.assayedOn,
      target && target.assayDate,
    );
    if (!assayedOn) return null;
    const assay = { assayedOn, date: assayedOn };
    const maxAgeDays = firstFinite(target && target.maxAgeDays, source && source.maxAgeDays);
    if (maxAgeDays != null) assay.maxAgeDays = maxAgeDays;
    return assay;
  }

  function expiryMismatch(name, record, assay, source) {
    if (!record || !assay) return null;
    const core = unitsCore();
    if (!core || typeof core.expiryOf !== 'function') return null;
    const channel = channelFor(record);
    const fit = channel && channel !== text(record.channel).toLowerCase()
      ? { ...record, channel }
      : record;
    const hit = core.expiryOf(fit, assay);
    if (!hit) return null;
    return decorate({
      code: CAL_MISMATCH,
      severity: 'error',
      message: `${name}: ${hit.message}`,
      axes: ['calibration'],
      part: name,
    }, source);
  }

  function calibrationDiagnostics(name, source, target) {
    const from = calibrationOf(source);
    const to = calibrationOf(target);
    const out = [];
    if (from && to) {
      const reasons = mismatchReasons(from, to);
      if (reasons.length) out.push(mismatchDiagnostic(name, 'the design calibration', reasons, source));
    }
    const expired = expiryMismatch(name, from, assayFor(source, target), source);
    if (expired) out.push(expired);
    if (from && from.reliable === false) {
      out.push(decorate({
        code: CAL_WARNING,
        severity: 'info',
        message: `${name}: characterization calibration is not reliable`,
        axes: ['calibration'],
        part: name,
      }, source));
    }
    return out;
  }

  function crossCalibrationDiagnostics(rows) {
    const calibrated = (rows || []).filter((row) => row && row.calibration);
    const out = [];
    for (let i = 0; i < calibrated.length; i++) {
      for (let j = i + 1; j < calibrated.length; j++) {
        const reasons = mismatchReasons(calibrated[j].calibration, calibrated[i].calibration);
        if (!reasons.length) continue;
        out.push(mismatchDiagnostic(calibrated[j].name, calibrated[i].name, reasons, calibrated[j].passport));
      }
    }
    return out;
  }

  return {
    FIELDS,
    AXES,
    TEMPERATURE_WARN_C,
    CODE,
    CAL_MISMATCH,
    CAL_WARNING,
    FACTOR_REL_TOL,
    checkDesign,
    toProv,
    hasPassport,
    formatCalibration,
  };
});
