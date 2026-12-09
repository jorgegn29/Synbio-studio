/* Blank-subtracted calibration of plate-reader and cytometer readings.
   A dilution series of fluorescein becomes molecules of equivalent fluorescein
   (MEFL). A dilution series of particles or colonies becomes particle
   equivalents for an absorbance or OD reading. The linear window is the
   longest contiguous run of levels that sit above the blank noise, below
   saturation, and reach minR2 by ordinary least squares on the level
   medians. Huber iteratively reweighted least squares then estimates the
   slope. absolute = (signal - blank - intercept) / slope.
   factor = 1 / slope, in absolute units per net arbitrary unit. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AbsoluteUnitsCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const NA = 6.02214076e23;
  const HUBER_C = 1.345;
  const DEFAULTS = Object.freeze({
    minPoints: 4,
    minR2: 0.98,
    noiseMultiplier: 3,
    saturationSlopeRatio: 0.5,
    carryoverRatio: 1.5,
    blankCvMax: 0.5,
    maxAgeDays: Object.freeze({ fluorescence: 1, absorbance: 7 }),
  });
  const CODES = Object.freeze({
    RANGE: 'E-CAL-RANGE',
    R2: 'E-CAL-R2',
    POINTS: 'E-CAL-POINTS',
    GAIN: 'E-CAL-GAIN',
    INSTRUMENT: 'E-CAL-INSTRUMENT',
    EXPIRED: 'E-CAL-EXPIRED',
    SAT: 'W-CAL-SAT',
    CARRY: 'W-CAL-CARRY',
    BLANK: 'W-CAL-BLANK',
  });

  function text(value) {
    return String(value ?? '').trim();
  }

  function finite(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function mean(values) {
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function sampleSd(values) {
    if (values.length < 2) return 0;
    const center = mean(values);
    const ss = values.reduce((sum, value) => sum + (value - center) ** 2, 0);
    return Math.sqrt(ss / (values.length - 1));
  }

  function quantile(sorted, q) {
    if (!sorted.length) return null;
    const pos = (sorted.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    return sorted[lo] * (hi - pos) + sorted[hi] * (pos - lo);
  }

  function median(values) {
    return quantile(values.slice().sort((a, b) => a - b), 0.5);
  }

  function diagnostic(code, message) {
    return { code, severity: code.startsWith('E-') ? 'error' : 'warning', message };
  }

  function channelOf(value) {
    const token = text(value).toLowerCase();
    if (/abs|od600|od\b|particle|colony|turbid/.test(token)) return 'absorbance';
    return 'fluorescence';
  }

  function unitOf(channel, override) {
    if (text(override)) return text(override);
    return channel === 'absorbance' ? 'particles' : 'MEFL';
  }

  function closeAmount(a, b) {
    return Math.abs(a - b) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b));
  }

  function moleculesFromFluorescein(concentrationUm, volumeUl) {
    const conc = finite(concentrationUm);
    const volume = finite(volumeUl);
    if (conc === null || volume === null || conc < 0 || volume < 0) return null;
    return conc * volume * 1e-12 * NA;
  }

  function particlesFromConcentration(particlesPerMl, volumeUl) {
    const count = finite(particlesPerMl);
    const volume = finite(volumeUl);
    if (count === null || volume === null || count < 0 || volume < 0) return null;
    return count * volume / 1000;
  }

  function blankStats(blank) {
    const values = (Array.isArray(blank) ? blank : blank == null || blank === '' ? [] : [blank])
      .map(finite)
      .filter((value) => value !== null);
    if (!values.length) return { values: [], mean: 0, sd: 0, se: 0, n: 0 };
    const sd = sampleSd(values);
    return { values, mean: mean(values), sd, se: values.length ? sd / Math.sqrt(values.length) : 0, n: values.length };
  }

  function groupLevelsClean(points, blankMean) {
    const sorted = points.slice().sort((a, b) => a.amount - b.amount);
    const levels = [];
    sorted.forEach((point) => {
      const last = levels[levels.length - 1];
      if (!last || !closeAmount(last.amount, point.amount)) {
        levels.push({ amount: point.amount, signals: [point.signal], amountSum: point.amount });
      } else {
        last.signals.push(point.signal);
        last.amountSum += point.amount;
        last.amount = last.amountSum / last.signals.length;
      }
    });
    return levels.map((level) => {
      const signal = median(level.signals);
      return {
        amount: level.amount,
        signals: level.signals.slice(),
        signal,
        meanSignal: mean(level.signals),
        net: signal - blankMean,
        n: level.signals.length,
      };
    });
  }

  function wls(xs, ys, weights) {
    let s0 = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let i = 0; i < xs.length; i++) {
      const w = weights[i];
      s0 += w;
      sx += w * xs[i];
      sy += w * ys[i];
      sxx += w * xs[i] * xs[i];
      sxy += w * xs[i] * ys[i];
    }
    const delta = s0 * sxx - sx * sx;
    if (!(delta > 0)) return null;
    return {
      slope: (s0 * sxy - sx * sy) / delta,
      intercept: (sy * sxx - sx * sxy) / delta,
      s0, sx, sxx, delta,
    };
  }

  function rSquared(xs, ys, fit) {
    if (!fit || xs.length < 2) return 0;
    const center = mean(ys);
    let ssTot = 0;
    let ssRes = 0;
    for (let i = 0; i < xs.length; i++) {
      const residual = ys[i] - (fit.intercept + fit.slope * xs[i]);
      ssTot += (ys[i] - center) ** 2;
      ssRes += residual ** 2;
    }
    if (ssTot <= 0) return 1;
    return Math.max(0, Math.min(1, 1 - ssRes / ssTot));
  }

  function dropSaturated(levels, ratio, ceiling) {
    const kept = levels.filter((level) => !(Number.isFinite(ceiling) && level.signal >= ceiling));
    const forced = levels.filter((level) => Number.isFinite(ceiling) && level.signal >= ceiling);
    if (kept.length < 3) return { kept, saturated: forced };
    const slopes = [];
    for (let i = 0; i < kept.length - 1; i++) {
      const dx = kept[i + 1].amount - kept[i].amount;
      const dy = kept[i + 1].net - kept[i].net;
      slopes.push(dx > 0 ? dy / dx : 0);
    }
    const positive = slopes.filter((slope) => slope > 0).sort((a, b) => a - b);
    const mid = positive.length ? positive[Math.floor((positive.length - 1) / 2)] : 0;
    if (!(mid > 0)) return { kept, saturated: forced };
    let cut = kept.length;
    for (let i = slopes.length - 1; i >= 0; i--) {
      if (slopes[i] < ratio * mid) cut = i + 1;
      else break;
    }
    return { kept: kept.slice(0, cut), saturated: kept.slice(cut).concat(forced) };
  }

  function chooseWindow(levels, minPoints, minR2) {
    if (levels.length < minPoints) {
      const xs = levels.map((level) => level.amount);
      const ys = levels.map((level) => level.net);
      const fit = xs.length >= 2 ? wls(xs, ys, xs.map(() => 1)) : null;
      return { levels, r2: fit && fit.slope > 0 ? rSquared(xs, ys, fit) : 0, short: true };
    }
    let passing = null;
    let best = null;
    for (let start = 0; start < levels.length; start++) {
      for (let end = start + minPoints - 1; end < levels.length; end++) {
        const slice = levels.slice(start, end + 1);
        const xs = slice.map((level) => level.amount);
        const ys = slice.map((level) => level.net);
        const fit = wls(xs, ys, xs.map(() => 1));
        if (!fit || !(fit.slope > 0)) continue;
        const r2 = rSquared(xs, ys, fit);
        const span = slice[slice.length - 1].amount - slice[0].amount;
        const candidate = { levels: slice, r2, count: slice.length, span, short: false };
        const better = (current) => !current
          || candidate.count > current.count
          || (candidate.count === current.count && candidate.span > current.span + 1e-12)
          || (candidate.count === current.count && Math.abs(candidate.span - current.span) <= 1e-12 && candidate.r2 > current.r2);
        if (r2 >= minR2 && better(passing)) passing = candidate;
        if (!best || candidate.r2 > best.r2 + 1e-12 || (Math.abs(candidate.r2 - best.r2) <= 1e-12 && better(best))) {
          best = candidate;
        }
      }
    }
    return passing || best || { levels: [], r2: 0, short: true };
  }

  function huber(xs, ys) {
    if (xs.length < 2) return null;
    let weights = xs.map(() => 1);
    let fit = wls(xs, ys, weights);
    if (!fit || !(fit.slope > 0)) return null;
    for (let iter = 0; iter < 50; iter++) {
      const residuals = xs.map((x, i) => ys[i] - (fit.intercept + fit.slope * x));
      const center = median(residuals);
      const scale = median(residuals.map((residual) => Math.abs(residual - center))) * 1.4826;
      if (!(scale > 0)) break;
      const nextWeights = residuals.map((residual) => {
        const u = Math.abs(residual - center) / scale;
        return u <= HUBER_C ? 1 : HUBER_C / u;
      });
      const next = wls(xs, ys, nextWeights);
      if (!next || !(next.slope > 0)) break;
      const change = Math.abs(next.slope - fit.slope) / Math.abs(fit.slope);
      weights = nextWeights;
      fit = next;
      if (change < 1e-10) break;
    }
    const residuals = xs.map((x, i) => ys[i] - (fit.intercept + fit.slope * x));
    const sse = residuals.reduce((sum, residual, i) => sum + weights[i] * residual * residual, 0);
    const df = Math.max(1, xs.length - 2);
    const sigma2 = sse / df;
    return {
      slope: fit.slope,
      intercept: fit.intercept,
      seSlope: Math.sqrt(Math.max(0, sigma2 * fit.s0 / fit.delta)),
      seIntercept: Math.sqrt(Math.max(0, sigma2 * fit.sxx / fit.delta)),
      cov: -sigma2 * fit.sx / fit.delta,
      sigma: Math.sqrt(Math.max(0, sigma2)),
      n: xs.length,
    };
  }

  function emptyFit(channel, unit, diagnostics, extra) {
    return {
      version: VERSION,
      channel,
      unit,
      reliable: false,
      slope: null,
      intercept: null,
      factor: null,
      factorSe: null,
      r2: extra && Number.isFinite(extra.r2) ? extra.r2 : null,
      diagnostics,
      codes: diagnostics.map((item) => item.code),
      levels: extra && extra.levels ? extra.levels : [],
      ...extra,
    };
  }

  function fitCalibrant(input) {
    const source = input || {};
    const channel = channelOf(source.channel);
    const unit = unitOf(channel, source.unit);
    const minPoints = finite(source.minPoints) || DEFAULTS.minPoints;
    const minR2 = finite(source.minR2) == null ? DEFAULTS.minR2 : finite(source.minR2);
    const noiseMultiplier = finite(source.noiseMultiplier) == null ? DEFAULTS.noiseMultiplier : finite(source.noiseMultiplier);
    const saturationSlopeRatio = finite(source.saturationSlopeRatio) || DEFAULTS.saturationSlopeRatio;
    const carryoverRatio = finite(source.carryoverRatio) || DEFAULTS.carryoverRatio;
    const diagnostics = [];
    const points = [];
    (Array.isArray(source.points) ? source.points : []).forEach((point) => {
      const amount = finite(point && (point.amount != null ? point.amount : point.molecules != null ? point.molecules : point.particles));
      const signal = finite(point && (point.signal != null ? point.signal : point.raw != null ? point.raw : point.au));
      if (amount === null || signal === null || !(amount > 0)) return;
      points.push({ amount, signal });
    });
    const blank = blankStats(source.blank);
    const levels = groupLevelsClean(points, blank.mean);
    if (blank.n >= 3 && blank.mean > 0 && blank.sd / blank.mean > (finite(source.blankCvMax) || DEFAULTS.blankCvMax)) {
      diagnostics.push(diagnostic(CODES.BLANK, 'Blank coefficient of variation is above 0.5.'));
    }
    if (levels.length && blank.mean > Math.min(...levels.map((level) => level.signal))) {
      diagnostics.push(diagnostic(CODES.BLANK, 'Blank mean is higher than the lowest calibrant signal.'));
    }
    const noise = blank.sd > 0 ? noiseMultiplier * blank.sd : 0;
    const above = levels.filter((level) => level.net > noise);
    const noiseLevels = levels.filter((level) => !(level.net > noise));
    const split = dropSaturated(above, saturationSlopeRatio, finite(source.instrumentCeiling));
    if (split.saturated.length) {
      diagnostics.push(diagnostic(CODES.SAT, `Saturated calibrant levels were excluded (${split.saturated.length}).`));
    }
    const chosen = chooseWindow(split.kept, minPoints, minR2);
    const used = new Set(chosen.levels);
    const describe = (level, role) => ({
      amount: level.amount,
      signal: level.signal,
      net: level.net,
      n: level.n,
      role,
    });
    const described = [
      ...noiseLevels.map((level) => describe(level, 'noise')),
      ...split.saturated.map((level) => describe(level, 'saturated')),
      ...split.kept.map((level) => describe(level, used.has(level) ? 'linear' : 'excluded')),
    ].sort((a, b) => a.amount - b.amount);
    const meta = {
      instrument: text(source.instrument),
      gain: source.gain == null || source.gain === '' ? '' : (finite(source.gain) == null ? text(source.gain) : finite(source.gain)),
      lot: text(source.lot),
      calibratedOn: text(source.calibratedOn || source.date),
      maxAgeDays: finite(source.maxAgeDays) == null ? DEFAULTS.maxAgeDays[channel] : finite(source.maxAgeDays),
      blankMean: blank.mean,
      blankSd: blank.sd,
      blankSe: blank.se,
      blankN: blank.n,
      minR2,
      minPoints,
      levels: described,
      r2: chosen.r2,
    };
    if (chosen.levels.length < minPoints || !(chosen.r2 >= 0)) {
      diagnostics.push(diagnostic(CODES.POINTS, `Only ${chosen.levels.length} calibrant levels are inside the linear window; ${minPoints} are required.`));
      return emptyFit(channel, unit, diagnostics, meta);
    }
    const rows = [];
    points.forEach((point) => {
      if (chosen.levels.some((level) => closeAmount(level.amount, point.amount))) {
        rows.push({ x: point.amount, y: point.signal - blank.mean });
      }
    });
    const fit = huber(rows.map((row) => row.x), rows.map((row) => row.y));
    if (!fit) {
      diagnostics.push(diagnostic(CODES.POINTS, 'The linear window has no positive slope.'));
      return emptyFit(channel, unit, diagnostics, meta);
    }
    if (chosen.r2 < minR2) {
      diagnostics.push(diagnostic(CODES.R2, `Calibration R² is ${chosen.r2.toFixed(4)}, below ${minR2}.`));
    }
    const minAmount = chosen.levels[0].amount;
    const maxAmount = chosen.levels[chosen.levels.length - 1].amount;
    const carry = [];
    levels.forEach((level) => {
      if (chosen.levels.some((item) => item === level)) return;
      if (!(level.amount > maxAmount)) return;
      const predicted = fit.intercept + fit.slope * level.amount;
      if (predicted > 0 && level.net > carryoverRatio * predicted) carry.push(level);
    });
    if (carry.length) {
      diagnostics.push(diagnostic(
        CODES.CARRY,
        `Signal above the dilution line after a higher calibrant (${carry.map((level) => level.amount).join(', ')}).`,
      ));
      described.forEach((level) => {
        if (carry.some((item) => closeAmount(item.amount, level.amount))) level.role = 'carryover';
      });
    }
    const maxLinearNet = Math.max(...chosen.levels.map((level) => level.net));
    const minLinearNet = Math.min(...chosen.levels.map((level) => level.net));
    const reliable = !diagnostics.some((item) => item.code === CODES.R2 || item.code === CODES.POINTS);
    return {
      version: VERSION,
      channel,
      unit,
      reliable,
      model: 'huber-irls',
      slope: fit.slope,
      slopeSe: fit.seSlope,
      intercept: fit.intercept,
      interceptSe: fit.seIntercept,
      cov: fit.cov,
      sigma: fit.sigma,
      factor: 1 / fit.slope,
      factorSe: fit.seSlope / (fit.slope ** 2),
      r2: chosen.r2,
      n: chosen.levels.length,
      nRows: fit.n,
      minAmount,
      maxAmount,
      minLinearNet,
      maxLinearNet,
      minLinearSignal: minLinearNet + blank.mean,
      maxLinearSignal: maxLinearNet + blank.mean,
      diagnostics,
      codes: diagnostics.map((item) => item.code),
      ...meta,
    };
  }

  function parseDay(value) {
    const match = text(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function gainsDiffer(calibration, assay) {
    const left = calibration ? calibration.gain : '';
    const right = assay ? assay.gain : '';
    if (left === '' || left == null || right === '' || right == null) return false;
    const a = finite(left);
    const b = finite(right);
    if (a !== null && b !== null) return a !== b;
    return text(left).toLowerCase() !== text(right).toLowerCase();
  }

  function instrumentsDiffer(calibration, assay) {
    const left = text(calibration && calibration.instrument);
    const right = text(assay && assay.instrument);
    if (!left || !right) return false;
    return left.toLowerCase() !== right.toLowerCase();
  }

  function expiryDiagnostic(fit, assay) {
    const calibrated = parseDay(fit && fit.calibratedOn);
    const assayed = parseDay(assay && (assay.assayedOn || assay.date));
    if (calibrated === null || assayed === null) return null;
    const age = Math.round((assayed - calibrated) / 86400000);
    const limit = finite(assay.maxAgeDays) == null
      ? (finite(fit.maxAgeDays) == null ? DEFAULTS.maxAgeDays[fit.channel] || 1 : fit.maxAgeDays)
      : finite(assay.maxAgeDays);
    if (age < 0) return diagnostic(CODES.EXPIRED, 'Calibration date is after the assay date.');
    if (age > limit) return diagnostic(CODES.EXPIRED, `Calibration is ${age} days older than the assay; the limit is ${limit}.`);
    return null;
  }

  function predictionSe(net, fit, blankVar) {
    const slope = fit.slope;
    const intercept = fit.intercept;
    const dIntercept = -1 / slope;
    const dSlope = -(net - intercept) / (slope ** 2);
    const dNet = 1 / slope;
    const variance = (dIntercept ** 2) * (fit.interceptSe ** 2)
      + (dSlope ** 2) * (fit.slopeSe ** 2)
      + (dNet ** 2) * blankVar
      + 2 * dIntercept * dSlope * (fit.cov || 0);
    return Math.sqrt(Math.max(0, variance));
  }

  function convertValue(rawValue, fit, assay) {
    const raw = finite(rawValue);
    const context = assay || {};
    if (!fit || fit.slope == null || !fit.reliable) {
      const diagnostics = (fit && fit.diagnostics ? fit.diagnostics.slice() : [diagnostic(CODES.POINTS, 'No usable calibration.')]);
      return {
        raw, net: null, absolute: null, se: null, unit: fit ? fit.unit : null,
        reliable: false, interval95: null, diagnostics, codes: diagnostics.map((item) => item.code),
      };
    }
    const diagnostics = [];
    if (gainsDiffer(fit, context)) diagnostics.push(diagnostic(CODES.GAIN, `Assay gain ${context.gain} differs from calibration gain ${fit.gain}.`));
    if (instrumentsDiffer(fit, context)) diagnostics.push(diagnostic(CODES.INSTRUMENT, `Assay instrument ${context.instrument} differs from calibration instrument ${fit.instrument}.`));
    const expired = expiryDiagnostic(fit, context);
    if (expired) diagnostics.push(expired);
    const blocked = diagnostics.length > 0;
    const blankMean = finite(context.blankMean) == null ? fit.blankMean : finite(context.blankMean);
    const blankVar = finite(context.blankVar) == null ? (fit.blankSe || 0) ** 2 : finite(context.blankVar);
    if (raw === null) {
      diagnostics.push(diagnostic(CODES.RANGE, 'Reading is not a finite number.'));
      return {
        raw, net: null, absolute: null, se: null, unit: fit.unit,
        reliable: false, interval95: null, diagnostics, codes: diagnostics.map((item) => item.code),
      };
    }
    const net = raw - blankMean;
    const absolute = (net - fit.intercept) / fit.slope;
    const se = predictionSe(net, fit, Math.max(0, blankVar));
    const tol = 1e-8 * Math.max(1, Math.abs(fit.maxLinearNet || 0));
    if (net > fit.maxLinearNet + tol) diagnostics.push(diagnostic(CODES.SAT, 'Reading is above the linear calibration window.'));
    else if (net < fit.minLinearNet - tol) diagnostics.push(diagnostic(CODES.RANGE, 'Reading is outside the linear calibration window.'));
    const hard = blocked || diagnostics.some((item) => item.code === CODES.GAIN || item.code === CODES.INSTRUMENT || item.code === CODES.EXPIRED);
    const reliable = !hard && !diagnostics.some((item) => item.code === CODES.SAT || item.code === CODES.RANGE);
    return {
      raw,
      net,
      absolute: hard ? null : absolute,
      se: hard ? null : se,
      unit: fit.unit,
      reliable,
      interval95: hard ? null : [absolute - 1.96 * se, absolute + 1.96 * se],
      diagnostics,
      codes: diagnostics.map((item) => item.code),
    };
  }

  function backgroundDrifts(background, fit) {
    if (!Array.isArray(background) || background.length < 4 || !fit) return false;
    const values = background.map(finite).filter((value) => value !== null);
    if (values.length < 4) return false;
    const third = Math.max(1, Math.floor(values.length / 3));
    const first = mean(values.slice(0, third));
    const last = mean(values.slice(-third));
    const noise = Math.max(fit.blankSd || 0, fit.sigma || 0, Math.abs(fit.blankMean || 0) * 0.01, 1e-9);
    return last > first + 3 * noise && last > (fit.blankMean || 0) + 3 * noise;
  }

  function convertSeries(series, fit, assay) {
    const options = assay || {};
    const rows = Array.isArray(series) ? series : [];
    const paired = Array.isArray(options.background) && options.background.length === rows.length;
    const points = rows.map((point, index) => {
      const raw = typeof point === 'number' ? point : finite(point && (point.raw != null ? point.raw : point.fluorescence != null ? point.fluorescence : point.signal));
      const t = typeof point === 'number' ? index : finite(point && (point.t != null ? point.t : point.time)) || 0;
      const local = { ...options };
      if (paired) {
        local.blankMean = finite(options.background[index]);
        local.blankVar = 0;
      }
      const converted = convertValue(raw, fit, local);
      let density = null;
      let cells = null;
      const od = point && finite(point.absorbance != null ? point.absorbance : point.od);
      if (options.densityFit && od !== null) {
        density = convertValue(od, options.densityFit, options.densityAssay || {});
        cells = perCell(converted, density);
      }
      return { t, ...converted, density, perCell: cells };
    });
    const diagnostics = [];
    if (paired && backgroundDrifts(options.background, fit)) {
      diagnostics.push(diagnostic(CODES.CARRY, 'Background rises along the series.'));
    }
    return {
      points,
      diagnostics,
      codes: diagnostics.map((item) => item.code),
      reliable: points.every((point) => point.reliable) && diagnostics.length === 0,
    };
  }

  function perCell(signal, density) {
    const diagnostics = [];
    if (!signal || signal.absolute == null || !density || density.absolute == null) {
      diagnostics.push(diagnostic(CODES.RANGE, 'Per-cell normalization needs calibrated fluorescence and density.'));
      return { perCell: null, se: null, unit: null, reliable: false, interval95: null, diagnostics, codes: [CODES.RANGE] };
    }
    if (!(density.absolute > 0)) {
      diagnostics.push(diagnostic(CODES.RANGE, 'Calibrated density is not positive.'));
      return { perCell: null, se: null, unit: null, reliable: false, interval95: null, diagnostics, codes: [CODES.RANGE] };
    }
    const value = signal.absolute / density.absolute;
    const seSignal = signal.se || 0;
    const seDensity = density.se || 0;
    const se = Math.sqrt((seSignal / density.absolute) ** 2 + (signal.absolute * seDensity / (density.absolute ** 2)) ** 2);
    const reliable = signal.reliable !== false && density.reliable !== false;
    if (!reliable) diagnostics.push(diagnostic(CODES.RANGE, 'Per-cell value uses a reading outside a reliable calibration.'));
    return {
      perCell: value,
      se,
      unit: `${signal.unit || 'MEFL'}/${density.unit || 'particle'}`,
      reliable,
      interval95: [value - 1.96 * se, value + 1.96 * se],
      diagnostics,
      codes: diagnostics.map((item) => item.code),
    };
  }

  function convertPlate(spec) {
    const source = spec || {};
    const fluorescenceFit = source.fluorescence || null;
    const absorbanceFit = source.absorbance || null;
    const assay = source.assay || {};
    const wells = (Array.isArray(source.wells) ? source.wells : []).map((well) => {
      const fluorescence = fluorescenceFit && finite(well.fluorescence != null ? well.fluorescence : well.raw) !== null
        ? convertValue(well.fluorescence != null ? well.fluorescence : well.raw, fluorescenceFit, assay)
        : null;
      const absorbance = absorbanceFit && finite(well.absorbance != null ? well.absorbance : well.od) !== null
        ? convertValue(well.absorbance != null ? well.absorbance : well.od, absorbanceFit, source.absorbanceAssay || {})
        : null;
      const series = Array.isArray(well.series)
        ? convertSeries(well.series, fluorescenceFit || absorbanceFit, {
          ...assay,
          background: well.background,
          densityFit: fluorescenceFit && absorbanceFit ? absorbanceFit : null,
          densityAssay: source.absorbanceAssay || {},
        })
        : null;
      return {
        id: well.id,
        fluorescence,
        absorbance,
        perCell: fluorescence && absorbance ? perCell(fluorescence, absorbance) : null,
        series,
      };
    });
    return { wells };
  }

  function convertDistribution(values, fit, assay) {
    const nums = (Array.isArray(values) ? values : []).map(finite).filter((value) => value !== null);
    if (!nums.length) {
      const diagnostics = [diagnostic(CODES.POINTS, 'No events to convert.')];
      return { n: 0, median: null, absolute: null, se: null, unit: fit ? fit.unit : null, reliable: false, saturatedFraction: 0, diagnostics, codes: [CODES.POINTS] };
    }
    const sorted = nums.slice().sort((a, b) => a - b);
    const converted = convertValue(quantile(sorted, 0.5), fit, assay || {});
    const ceiling = fit && Number.isFinite(fit.maxLinearSignal) ? fit.maxLinearSignal : Infinity;
    const saturatedFraction = nums.filter((value) => value > ceiling).length / nums.length;
    const diagnostics = converted.diagnostics.slice();
    if (saturatedFraction > 0.01) {
      diagnostics.push(diagnostic(CODES.SAT, `${(saturatedFraction * 100).toFixed(1)}% of events are above the linear calibration window.`));
    }
    return {
      n: nums.length,
      median: quantile(sorted, 0.5),
      mean: mean(nums),
      absolute: converted.absolute,
      se: converted.se,
      unit: converted.unit,
      interval95: converted.interval95,
      saturatedFraction,
      reliable: converted.reliable && saturatedFraction <= 0.01,
      diagnostics,
      codes: diagnostics.map((item) => item.code),
    };
  }

  function parseTable(text, options) {
    const mode = textMode(options && options.mode);
    const points = [];
    String(text || '').split(/\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      if (/[A-Za-z]/.test(trimmed)) return;
      const nums = trimmed.split(/[\s,;]+/).filter(Boolean).map(Number);
      if (nums.some((value) => !Number.isFinite(value))) return;
      if (mode === 'amount' && nums.length >= 2) {
        nums.slice(1).forEach((signal) => points.push({ amount: nums[0], signal }));
      } else if (mode === 'fluorescein' && nums.length >= 3) {
        const amount = moleculesFromFluorescein(nums[0], nums[1]);
        if (amount > 0) nums.slice(2).forEach((signal) => points.push({ amount, signal }));
      } else if (mode === 'particles' && nums.length >= 3) {
        const amount = particlesFromConcentration(nums[0], nums[1]);
        if (amount > 0) nums.slice(2).forEach((signal) => points.push({ amount, signal }));
      }
    });
    return points;
  }

  function textMode(mode) {
    const token = text(mode).toLowerCase();
    if (token === 'fluorescein' || token === 'mefl') return 'fluorescein';
    if (token === 'particles' || token === 'od') return 'particles';
    return 'amount';
  }

  function wellsFromReader(data) {
    const wells = data && data.wells ? data.wells : {};
    return Object.keys(wells).map((id) => {
      const well = wells[id] || {};
      const rawList = Array.isArray(well.raw) && well.raw.length
        ? well.raw
        : (Array.isArray(well.values) ? well.values : []);
      const kinetic = Array.isArray(well.kinetic) ? well.kinetic : [];
      const series = kinetic.length
        ? kinetic.map((point, index) => ({
          t: finite(point && (point.time != null ? point.time : point.t)) || index,
          raw: finite(point && (point.value != null ? point.value : point.raw)),
        })).filter((point) => point.raw !== null)
        : rawList.map((raw, index) => ({ t: index, raw: finite(raw) })).filter((point) => point.raw !== null);
      return { id, raw: series.length ? series[0].raw : null, series };
    });
  }

  function lockRecord(fit) {
    const source = fit || {};
    const numberOrNull = (value) => (Number.isFinite(value) ? value : null);
    return {
      channel: source.channel || '',
      unit: source.unit || '',
      instrument: text(source.instrument),
      gain: source.gain == null || source.gain === '' ? '' : source.gain,
      lot: text(source.lot),
      calibratedOn: text(source.calibratedOn),
      factor: numberOrNull(source.factor),
      factorSe: numberOrNull(source.factorSe),
      slope: numberOrNull(source.slope),
      intercept: numberOrNull(source.intercept),
      r2: numberOrNull(source.r2),
      reliable: source.reliable === true,
    };
  }

  function expiryOf(record, assay) {
    return expiryDiagnostic(record, assay || {});
  }

  function characterize(passport, fit, measurement) {
    const base = passport && typeof passport === 'object' ? { ...passport } : {};
    base.calibration = lockRecord(fit);
    if (fit && Number.isFinite(Number(fit.maxAgeDays))) base.calibration.maxAgeDays = Number(fit.maxAgeDays);
    if (!base.instrument && fit && fit.instrument) base.instrument = fit.instrument;
    if (measurement) {
      const cells = measurement.perCell && typeof measurement.perCell === 'object' ? measurement.perCell : null;
      base.readout = {
        absolute: Number.isFinite(measurement.absolute) ? measurement.absolute : null,
        se: Number.isFinite(measurement.se) ? measurement.se : null,
        unit: measurement.unit || (fit && fit.unit) || '',
        perCell: cells && Number.isFinite(cells.perCell) ? cells.perCell : null,
        perCellSe: cells && Number.isFinite(cells.se) ? cells.se : null,
        perCellUnit: cells ? cells.unit : '',
        reliable: measurement.reliable !== false && (!cells || cells.reliable !== false),
      };
    }
    return base;
  }

  function anchorReporter(predictedNm, measurement) {
    const absolute = measurement && typeof measurement === 'object' ? measurement.absolute : finite(measurement);
    const se = measurement && typeof measurement === 'object' && Number.isFinite(measurement.se) ? measurement.se : 0;
    const predicted = finite(predictedNm);
    if (!(predicted > 0) || !Number.isFinite(absolute)) {
      const diagnostics = [diagnostic(CODES.RANGE, 'Anchoring needs a positive predicted nM value and a calibrated absolute reading.')];
      return { fluorescencePerNM: null, fluorescencePerNMSe: null, unit: 'MEFL', reliable: false, diagnostics, codes: [CODES.RANGE] };
    }
    return {
      fluorescencePerNM: absolute / predicted,
      fluorescencePerNMSe: predicted > 0 ? se / predicted : 0,
      unit: (measurement && measurement.unit) || 'MEFL',
      source: 'absolute-calibration',
      reliable: !(measurement && measurement.reliable === false),
      diagnostics: [],
      codes: [],
    };
  }

  function simulationParameters(fit, anchor) {
    const record = lockRecord(fit);
    const out = {
      calibrationChannel: record.channel,
      calibrationUnit: record.unit,
      calibrationFactor: record.factor,
      calibrationFactorSe: record.factorSe,
      calibrationGain: record.gain,
      calibrationInstrument: record.instrument,
      calibrationLot: record.lot,
      calibrationDate: record.calibratedOn,
    };
    if (anchor && Number.isFinite(anchor.fluorescencePerNM)) {
      out.fluorescencePerNM = anchor.fluorescencePerNM;
      out.fluorescenceUnit = anchor.unit || record.unit || 'MEFL';
    }
    return out;
  }

  return {
    VERSION,
    NA,
    DEFAULTS,
    CODES,
    moleculesFromFluorescein,
    particlesFromConcentration,
    fitCalibrant,
    convertValue,
    convertSeries,
    convertPlate,
    convertDistribution,
    perCell,
    parseTable,
    wellsFromReader,
    lockRecord,
    expiryOf,
    characterize,
    anchorReporter,
    simulationParameters,
  };
});
