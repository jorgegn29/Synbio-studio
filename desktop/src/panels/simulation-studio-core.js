(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SimulationStudioCore = api;
})(globalThis, function () {
  'use strict';
  const rates = ['k_txn', 'k_tln', 'd_mRNA', 'd_protein', 'k_mat'];
  const defaults = { k_txn: 2, k_tln: 0.4, d_mRNA: 0.12, d_protein: 0.01, k_mat: 0.035, molToNM: 1, flPerNM: 1 };
  const config = () => ({ horizon: 360, start: 30, duration: 120, amplitude: 1, mode: 'pulse', uncertainty: 20, seed: 42, target: 100 });
  function validate(input) {
    const model = {};
    for (const key of [...rates, 'molToNM']) {
      const n = Number(input.model?.[key]);
      if (!Number.isFinite(n) || n <= 0 || n > (rates.includes(key) ? 50 : 1e6)) throw new Error(`Parámetro inválido: ${key}. Debe ser positivo y estar dentro del rango admitido.`);
      model[key] = n;
    }
    model.flPerNM = Number(input.model?.flPerNM) || 1;
    const c = { ...input.config };
    for (const key of ['horizon', 'start', 'duration', 'amplitude', 'uncertainty', 'seed', 'target']) {
      c[key] = Number(c[key]);
      if (!Number.isFinite(c[key])) throw new Error(`Configuración inválida: ${key}.`);
    }
    if (c.horizon < 10 || c.horizon > 720 || c.start < 0 || c.start >= c.horizon || c.duration <= 0 || c.duration > 720 || c.amplitude <= 0 || c.amplitude > 10 || c.uncertainty < 0 || c.uncertainty > 80 || c.target <= 0 || !['step', 'pulse', 'double'].includes(c.mode)) throw new Error('Revisa duración, entrada, incertidumbre y objetivo.');
    if (!Number.isSafeInteger(c.seed) || c.seed < 1 || c.seed > 2147483647) throw new Error('Usa una semilla entera entre 1 y 2147483647.');
    return { model, config: c };
  }
  function stimulus(t, c) {
    if (t < c.start) return 0;
    if (c.mode === 'step') return c.amplitude;
    const end = c.start + c.duration;
    if (t < end) return c.amplitude;
    return c.mode === 'double' && t >= end + c.duration && t < end + 2 * c.duration ? c.amplitude : 0;
  }
  function trajectory(model, c) {
    let y = [0, 0, 0];
    let t = 0;
    const output = [];
    const count = 240;
    const boundaries = [c.start, c.start + c.duration, c.start + 2 * c.duration, c.start + 3 * c.duration];
    const maxStep = Math.min(0.5, 0.5 / Math.max(model.d_mRNA, model.d_protein + model.k_mat));
    function slope(v, input) {
      return [model.k_txn * input - model.d_mRNA * v[0], model.k_tln * v[0] - (model.d_protein + model.k_mat) * v[1], model.k_mat * v[1] - model.d_protein * v[2]];
    }
    for (let i = 0; i <= count; i++) {
      const until = c.horizon * i / count;
      while (t < until - 1e-9) {
        let h = Math.min(maxStep, until - t);
        for (const b of boundaries) if (b > t + 1e-9 && b < t + h) h = b - t;
        const input = stimulus(t + h / 2, c);
        const k1 = slope(y, input);
        const k2 = slope(y.map((v, j) => v + h * k1[j] / 2), input);
        const k3 = slope(y.map((v, j) => v + h * k2[j] / 2), input);
        const k4 = slope(y.map((v, j) => v + h * k3[j]), input);
        y = y.map((v, j) => Math.max(0, v + h * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6));
        t += h;
      }
      output.push({ t: until, value: y[2] * model.molToNM, mrna: y[0] * model.molToNM, total: (y[1] + y[2]) * model.molToNM, input: stimulus(until, c) });
    }
    return output;
  }
  function at(series, t) {
    if (t < 0 || t > series.at(-1).t) return null;
    const i = Math.min(series.length - 2, Math.floor(t / series.at(-1).t * (series.length - 1)));
    const a = series[i]; const b = series[i + 1];
    return a.value + (b.value - a.value) * (t - a.t) / (b.t - a.t);
  }
  function metrics(series, c) {
    const peak = series.reduce((a, b) => a.value > b.value ? a : b);
    let auc = 0;
    for (let i = 1; i < series.length; i++) auc += (series[i].value + series[i - 1].value) * (series[i].t - series[i - 1].t) / 2;
    return { peak: peak.value, peakTime: peak.t, final: series.at(-1).value, auc, crossing: series.find((p) => p.value >= c.target)?.t ?? null };
  }
  function run(input) {
    const { model, config: c } = validate(input);
    const base = trajectory(model, c);
    let seed = c.seed >>> 0;
    const rand = () => { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296; };
    const ensemble = Array.from({ length: 48 }, () => {
      const m = { ...model };
      rates.forEach((key) => { m[key] *= 1 + (2 * rand() - 1) * c.uncertainty / 100; });
      return trajectory(m, c);
    });
    const quantile = (list, p) => list[Math.floor((list.length - 1) * p)];
    const band = base.map((point, i) => {
      const values = ensemble.map((series) => series[i].value).sort((a, b) => a - b);
      return { t: point.t, low: quantile(values, .1), high: quantile(values, .9), median: quantile(values, .5) };
    });
    const variants = [0.5, 1, 2].map((scale) => {
      const series = scale === 1 ? base : trajectory({ ...model, k_txn: model.k_txn * scale }, c);
      return { scale, series, metrics: metrics(series, c) };
    });
    const baseMetrics = metrics(base, c);
    const sensitivity = rates.map((key) => {
      const low = metrics(trajectory({ ...model, [key]: model[key] * .9 }, c), c).auc;
      const high = metrics(trajectory({ ...model, [key]: model[key] * 1.1 }, c), c).auc;
      return { key, elasticity: baseMetrics.auc ? (high - low) / (.2 * baseMetrics.auc) : 0 };
    }).sort((a, b) => Math.abs(b.elasticity) - Math.abs(a.elasticity));
    const candidates = band.map((p) => ({ ...p, spread: p.high - p.low })).filter((p) => p.t >= c.start);
    const sampling = [];
    for (const p of candidates.sort((a, b) => b.spread - a.spread)) {
      if (p.spread > 1e-9 && sampling.every((v) => Math.abs(v.t - p.t) >= c.horizon / 12)) sampling.push(p);
      if (sampling.length === 4) break;
    }
    return { model, config: c, base, band, variants, metrics: baseMetrics, sensitivity, sampling,
      targetFraction: ensemble.filter((series) => metrics(series, c).crossing !== null).length / ensemble.length };
  }
  function parseCsv(text) {
    if (String(text).length > 2e6) throw new Error('El CSV supera 2 MB.');
    const delimiter = text.split(/\r?\n/)[0].includes(';') ? ';' : ',';
    const rows = []; let row = []; let cell = ''; let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
      else if (!quoted && (ch === delimiter || ch === '\n')) { row.push(cell.trim()); cell = ''; if (ch === '\n') { if (row.some(Boolean)) rows.push(row); row = []; } }
      else if (ch !== '\r' || quoted) cell += ch;
    }
    if (quoted) throw new Error('CSV con comillas sin cerrar.');
    row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
    if (rows.length < 5 || rows.length > 5001 || rows[0].length < 2) throw new Error('Necesitas cabeceras y de 4 a 5.000 filas.');
    const headers = rows.shift();
    if (rows.some((r) => r.length !== headers.length)) throw new Error('Las filas del CSV tienen distinto número de columnas.');
    return { headers, rows };
  }
  function fit(result, dataset, timeIndex, valueIndex, timeScale = 1) {
    const points = dataset.rows.map((row) => {
      const t = row[timeIndex]?.trim(); const v = row[valueIndex]?.trim();
      if (!t || !v || !Number.isFinite(Number(t)) || !Number.isFinite(Number(v))) throw new Error('Las columnas elegidas deben contener números en todas las filas.');
      return { t: Number(t) * timeScale, value: Number(v) };
    }).sort((a, b) => a.t - b.t);
    if (points[0].t < 0 || points.at(-1).t > result.config.horizon) throw new Error('Los tiempos deben estar dentro del horizonte simulado.');
    const unique = [...new Set(points.map((p) => p.t))];
    if (unique.length < 4) throw new Error('Necesitas al menos cuatro tiempos distintos.');
    const cut = unique[Math.max(2, Math.floor(unique.length * .75))];
    const training = points.filter((p) => p.t < cut);
    const validation = points.filter((p) => p.t >= cut);
    const xs = training.map((p) => at(result.base, p.t));
    const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
    const meanY = training.reduce((a, b) => a + b.value, 0) / training.length;
    const variance = xs.reduce((s, x) => s + (x - meanX) ** 2, 0);
    if (variance < 1e-12) throw new Error('La trayectoria no varía en los tiempos de ajuste. Cambia la entrada o el intervalo.');
    const gain = Math.max(0, xs.reduce((s, x, i) => s + (x - meanX) * (training[i].value - meanY), 0) / variance);
    const offset = meanY - gain * meanX;
    const residuals = points.map((p) => ({ ...p, predicted: gain * at(result.base, p.t) + offset, validation: p.t >= cut }));
    const rmse = (list) => Math.sqrt(list.reduce((s, p) => s + (p.value - (gain * at(result.base, p.t) + offset)) ** 2, 0) / list.length);
    return { gain, offset, cut, training: training.length, validation: validation.length, trainRmse: rmse(training), validationRmse: rmse(validation), residuals };
  }
  return { defaults, config, validate, stimulus, trajectory, metrics, at, run, parseCsv, fit, rates };
});
