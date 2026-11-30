/**
 * interactive-charts.js — Chart.js wrapper for SynBio Studio
 * Creates interactive scientific visualizations: growth curves, ODE solutions,
 * Gillespie SSA, expression kinetics, dose-response, and general data plots.
 * Requires Chart.js 4.x loaded from CDN.
 */
'use strict';

window.InteractiveCharts = (function () {

  // Chart.js global defaults for dark theme
  function setDarkTheme() {
    if (!window.Chart) return;
    Chart.defaults.color = '#ccc';
    Chart.defaults.borderColor = 'rgba(255,255,255,0.1)';
    Chart.defaults.plugins.legend.labels.color = '#ccc';
    Chart.defaults.plugins.title.color = '#eee';
    Chart.defaults.scale.grid = { color: 'rgba(255,255,255,0.08)' };
    Chart.defaults.scale.ticks = { color: '#aaa' };
  }

  // Color palette optimized for dark backgrounds
  const COLORS = [
    '#58a6ff', // blue
    '#3fb950', // green
    '#f85149', // red
    '#d29922', // yellow
    '#bc8cff', // purple
    '#f0883e', // orange
    '#79c0ff', // light blue
    '#56d364', // light green
    '#ff7b72', // light red
    '#e3b341', // gold
  ];

  const chartInstances = new Map();
  let cleanupObserver = null;

  function ensureLifecycleHooks() {
    if (cleanupObserver || typeof MutationObserver === 'undefined') return;

    cleanupObserver = new MutationObserver(() => {
      cleanupDetachedCharts();
    });

    const startObserver = () => {
      if (!document.body) return;
      cleanupObserver.observe(document.body, { childList: true, subtree: true });
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startObserver, { once: true });
    } else {
      startObserver();
    }

    window.addEventListener('pagehide', destroyAll);
    window.addEventListener('beforeunload', destroyAll);
  }

  function cleanupDetachedCharts() {
    for (const [canvas, chart] of chartInstances.entries()) {
      if (canvas && canvas.isConnected) continue;
      try {
        chart.destroy();
      } catch (_) {}
      chartInstances.delete(canvas);
    }
  }

  function getChart(target) {
    if (typeof target === 'string') {
      for (const [canvas, chart] of chartInstances.entries()) {
        if (canvas?.id === target) return { canvas, chart };
      }
      return null;
    }
    if (!target) return null;
    const chart = chartInstances.get(target);
    return chart ? { canvas: target, chart } : null;
  }

  function registerChart(canvas, chart) {
    if (!canvas || !chart) return chart;
    ensureLifecycleHooks();
    destroyChart(canvas);
    chartInstances.set(canvas, chart);
    return chart;
  }

  /**
   * Destroy a chart instance if it exists
   */
  function destroyChart(target) {
    const entry = getChart(target);
    if (!entry) return;
    try {
      entry.chart.destroy();
    } catch (_) {}
    chartInstances.delete(entry.canvas);
  }

  function destroyChartsIn(container) {
    const root = typeof container === 'string' ? document.getElementById(container) : container;
    if (!root) return;

    for (const [canvas] of Array.from(chartInstances.entries())) {
      if (root.contains(canvas)) destroyChart(canvas);
    }
  }

  /**
   * Get or create a canvas element in the given container
   * @param {HTMLElement|string} container - DOM element or ID
   * @param {string} canvasId - ID for the canvas element
   * @param {number} height - Canvas height in pixels (default 300)
   * @returns {HTMLCanvasElement}
   */
  function getCanvas(container, canvasId, height = 300) {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) throw new Error('Container not found: ' + container);

    let canvas = document.getElementById(canvasId);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.id = canvasId;
      canvas.style.width = '100%';
      canvas.style.maxHeight = height + 'px';
      el.appendChild(canvas);
    }
    return canvas;
  }

  ensureLifecycleHooks();


  // ──────────────────────────────────────────────────────────────────
  // §1  Line Chart (for time series, ODE solutions, growth curves)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Create a multi-series line chart
   * @param {HTMLElement|string} container
   * @param {Object} opts
   * @param {string} opts.title - Chart title
   * @param {string} opts.xLabel - X-axis label
   * @param {string} opts.yLabel - Y-axis label
   * @param {Array<number>} opts.xData - X-axis data points
   * @param {Array<{label:string, data:Array<number>, color?:string}>} opts.series
   * @param {boolean} opts.logScale - Use logarithmic Y scale
   * @param {number} opts.height - Chart height in pixels
   * @returns {Chart} Chart.js instance
   */
  function lineChart(container, opts) {
    if (!window.Chart) { console.warn('Chart.js not loaded'); return null; }
    setDarkTheme();

    const canvasId = 'chart-line-' + (opts.id || Date.now());
    destroyChart(canvasId);
    const canvas = getCanvas(container, canvasId, opts.height || 300);

    const datasets = (opts.series || []).map((s, i) => ({
      label: s.label || `Series ${i + 1}`,
      data: s.data,
      borderColor: s.color || COLORS[i % COLORS.length],
      backgroundColor: (s.color || COLORS[i % COLORS.length]) + '20',
      borderWidth: 2,
      pointRadius: s.data.length > 50 ? 0 : 3,
      pointHoverRadius: 5,
      tension: 0.3,
      fill: s.fill || false,
    }));

    const chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: opts.xData || datasets[0]?.data.map((_, i) => i),
        datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: { display: !!opts.title, text: opts.title || '', font: { size: 14 } },
          legend: { display: datasets.length > 1, position: 'top' },
          tooltip: { mode: 'index', intersect: false },
        },
        scales: {
          x: {
            title: { display: !!opts.xLabel, text: opts.xLabel || '' },
            ticks: { maxTicksLimit: 12 },
          },
          y: {
            type: opts.logScale ? 'logarithmic' : 'linear',
            title: { display: !!opts.yLabel, text: opts.yLabel || '' },
            beginAtZero: !opts.logScale,
          },
        },
        interaction: { mode: 'nearest', axis: 'x', intersect: false },
        animation: { duration: 500 },
      },
    });

    return registerChart(canvas, chart);
  }


  // ──────────────────────────────────────────────────────────────────
  // §2  Bar Chart (for expression levels, counts, comparisons)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Create a bar chart
   * @param {HTMLElement|string} container
   * @param {Object} opts
   * @param {string} opts.title
   * @param {Array<string>} opts.labels - Category labels
   * @param {Array<{label:string, data:Array<number>, color?:string}>} opts.series
   * @param {boolean} opts.horizontal - Horizontal bars
   * @param {boolean} opts.stacked - Stacked bars
   * @returns {Chart}
   */
  function barChart(container, opts) {
    if (!window.Chart) { console.warn('Chart.js not loaded'); return null; }
    setDarkTheme();

    const canvasId = 'chart-bar-' + (opts.id || Date.now());
    destroyChart(canvasId);
    const canvas = getCanvas(container, canvasId, opts.height || 300);

    const datasets = (opts.series || []).map((s, i) => ({
      label: s.label || `Series ${i + 1}`,
      data: s.data,
      backgroundColor: s.color || COLORS[i % COLORS.length] + '80',
      borderColor: s.color || COLORS[i % COLORS.length],
      borderWidth: 1,
    }));

    const chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: opts.labels || [], datasets },
      options: {
        indexAxis: opts.horizontal ? 'y' : 'x',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: { display: !!opts.title, text: opts.title || '' },
          legend: { display: datasets.length > 1 },
        },
        scales: {
          x: { stacked: opts.stacked || false },
          y: { stacked: opts.stacked || false, beginAtZero: true },
        },
        animation: { duration: 400 },
      },
    });

    return registerChart(canvas, chart);
  }


  // ──────────────────────────────────────────────────────────────────
  // §3  Scatter Plot (for correlations, clustering)
  // ──────────────────────────────────────────────────────────────────

  /**
   * Create a scatter plot
   * @param {HTMLElement|string} container
   * @param {Object} opts
   * @param {string} opts.title
   * @param {string} opts.xLabel
   * @param {string} opts.yLabel
   * @param {Array<{label:string, data:Array<{x:number,y:number}>, color?:string}>} opts.series
   * @returns {Chart}
   */
  function scatterPlot(container, opts) {
    if (!window.Chart) { console.warn('Chart.js not loaded'); return null; }
    setDarkTheme();

    const canvasId = 'chart-scatter-' + (opts.id || Date.now());
    destroyChart(canvasId);
    const canvas = getCanvas(container, canvasId, opts.height || 300);

    const datasets = (opts.series || []).map((s, i) => ({
      label: s.label || `Series ${i + 1}`,
      data: s.data,
      backgroundColor: s.color || COLORS[i % COLORS.length] + '80',
      borderColor: s.color || COLORS[i % COLORS.length],
      pointRadius: 5,
      pointHoverRadius: 8,
    }));

    const chart = new Chart(canvas, {
      type: 'scatter',
      data: { datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          title: { display: !!opts.title, text: opts.title || '' },
          legend: { display: datasets.length > 1 },
        },
        scales: {
          x: { title: { display: !!opts.xLabel, text: opts.xLabel || '' } },
          y: { title: { display: !!opts.yLabel, text: opts.yLabel || '' } },
        },
      },
    });

    return registerChart(canvas, chart);
  }


  // ──────────────────────────────────────────────────────────────────
  // §4  Specialized Biology Charts
  // ──────────────────────────────────────────────────────────────────

  /**
   * Growth curve chart with log scale option
   * @param {HTMLElement|string} container
   * @param {Array<{time:number, od:number}>} data - Time-OD pairs
   * @param {Object} opts - {title, logScale}
   */
  function growthCurve(container, data, opts = {}) {
    return lineChart(container, {
      id: 'growth-' + Date.now(),
      title: opts.title || 'Curva de Crecimiento',
      xLabel: 'Tiempo (h)',
      yLabel: 'OD600',
      xData: data.map(d => d.time),
      series: [{ label: 'OD600', data: data.map(d => d.od), color: '#3fb950' }],
      logScale: opts.logScale || false,
      height: opts.height || 300,
    });
  }

  /**
   * ODE solution plot (multiple variables over time)
   * @param {HTMLElement|string} container
   * @param {Object} solution - {times: number[], variables: {name: string, values: number[]}[]}
   * @param {Object} opts
   */
  function odePlot(container, solution, opts = {}) {
    return lineChart(container, {
      id: 'ode-' + Date.now(),
      title: opts.title || 'Solución ODE (RK4)',
      xLabel: 'Tiempo',
      yLabel: 'Concentración',
      xData: solution.times,
      series: solution.variables.map((v, i) => ({
        label: v.name,
        data: v.values,
        color: COLORS[i % COLORS.length],
      })),
      height: opts.height || 300,
    });
  }

  /**
   * Dose-response curve (Hill equation)
   * @param {HTMLElement|string} container
   * @param {Object} params - {Kd, n, min, max, doses}
   * @param {Object} opts
   */
  function doseResponse(container, params, opts = {}) {
    const Kd = params.Kd || 1;
    const n = params.n || 2;
    const ymin = params.min || 0;
    const ymax = params.max || 1;
    const doses = params.doses || [];

    // Generate smooth curve
    const points = 100;
    const xMin = Math.log10(Kd) - 2;
    const xMax = Math.log10(Kd) + 2;
    const xData = [];
    const yData = [];
    for (let i = 0; i <= points; i++) {
      const logX = xMin + (xMax - xMin) * i / points;
      const x = Math.pow(10, logX);
      const y = ymin + (ymax - ymin) * Math.pow(x, n) / (Math.pow(Kd, n) + Math.pow(x, n));
      xData.push(x.toExponential(1));
      yData.push(y);
    }

    const series = [{ label: `Hill (Kd=${Kd}, n=${n})`, data: yData, color: '#58a6ff' }];

    // Add experimental data points if provided
    if (doses.length > 0) {
      series.push({
        label: 'Experimental',
        data: doses.map(d => d.response),
        color: '#f85149',
      });
    }

    return lineChart(container, {
      id: 'dose-response-' + Date.now(),
      title: opts.title || 'Curva Dosis-Respuesta',
      xLabel: 'Concentración',
      yLabel: 'Respuesta',
      xData,
      series,
      height: opts.height || 300,
    });
  }

  /**
   * Amino acid composition bar chart
   * @param {HTMLElement|string} container
   * @param {Object} composition - { A: 12, C: 3, D: 15, ... }
   * @param {Object} opts
   */
  function aaCompositionChart(container, composition, opts = {}) {
    const aas = 'ACDEFGHIKLMNPQRSTVWY'.split('');
    const labels = aas;
    const data = aas.map(aa => composition[aa] || 0);
    const total = data.reduce((a, b) => a + b, 0);
    const pctData = data.map(d => ((d / total) * 100));

    // Color by property
    const aaColors = aas.map(aa => {
      if ('DE'.includes(aa)) return '#f85149';     // acidic (red)
      if ('KRH'.includes(aa)) return '#58a6ff';    // basic (blue)
      if ('AILMFWPV'.includes(aa)) return '#d29922'; // hydrophobic (yellow)
      if ('STYCNQ'.includes(aa)) return '#3fb950';   // polar (green)
      return '#666';                                   // special (G)
    });

    return barChart(container, {
      id: 'aa-comp-' + Date.now(),
      title: opts.title || 'Composición de Aminoácidos',
      labels,
      series: [{
        label: '% Composición',
        data: pctData,
        // Can't set per-bar colors directly in series, use single color
        color: '#58a6ff',
      }],
      height: opts.height || 250,
    });
  }

  /**
   * Gillespie SSA (Stochastic Simulation Algorithm) time series
   * @param {HTMLElement|string} container
   * @param {Object} params
   * @param {Array<{name:string, initial:number}>} params.species
   * @param {Array<{rate:number, reactants:Object, products:Object}>} params.reactions
   * @param {number} params.tEnd - Simulation end time
   * @param {number} params.runs - Number of stochastic runs (default 5)
   * @param {Object} opts
   */
  function gillespieSSA(container, params, opts = {}) {
    const species = params.species || [
      { name: 'mRNA', initial: 0 },
      { name: 'Protein', initial: 0 },
    ];
    const tEnd = params.tEnd || 1000;
    const runs = Math.min(params.runs || 5, 10);

    // Run SSA simulations
    const allResults = [];
    for (let run = 0; run < runs; run++) {
      const state = {};
      species.forEach(s => { state[s.name] = s.initial; });

      const timePoints = [0];
      const speciesTrace = {};
      species.forEach(s => { speciesTrace[s.name] = [s.initial]; });

      let t = 0;
      let steps = 0;
      const maxSteps = 100000;

      while (t < tEnd && steps < maxSteps) {
        // Simple two-reaction model: transcription + degradation for each species
        // Rate: k_prod * (upstream or 1) and k_deg * species_count
        const rates = [];
        species.forEach((s, i) => {
          const kProd = s.kProd || (i === 0 ? 0.5 : 0.1 * (state[species[0]?.name] || 1));
          const kDeg = s.kDeg || 0.01;
          rates.push(kProd);       // production
          rates.push(kDeg * state[s.name]); // degradation
        });

        const totalRate = rates.reduce((a, b) => a + b, 0);
        if (totalRate <= 0) break;

        // Time to next event (exponential)
        const dt = -Math.log(1 - Math.random()) / totalRate;
        t += dt;
        if (t > tEnd) break;

        // Determine which reaction fires
        let cumRate = 0;
        const r = Math.random() * totalRate;
        for (let i = 0; i < rates.length; i++) {
          cumRate += rates[i];
          if (r < cumRate) {
            const specIdx = Math.floor(i / 2);
            if (i % 2 === 0) {
              state[species[specIdx].name]++; // production
            } else {
              state[species[specIdx].name] = Math.max(0, state[species[specIdx].name] - 1); // degradation
            }
            break;
          }
        }

        // Sample at regular intervals
        if (steps % 10 === 0 || t >= tEnd) {
          timePoints.push(Math.round(t * 10) / 10);
          species.forEach(s => { speciesTrace[s.name].push(state[s.name]); });
        }
        steps++;
      }

      allResults.push({ timePoints, speciesTrace });
    }

    // Create chart with all runs overlaid
    const combinedSeries = [];
    species.forEach((s, sIdx) => {
      allResults.forEach((result, rIdx) => {
        combinedSeries.push({
          label: rIdx === 0 ? s.name : `${s.name} (run ${rIdx + 1})`,
          data: result.speciesTrace[s.name],
          color: COLORS[sIdx % COLORS.length] + (rIdx === 0 ? '' : '60'),
        });
      });
    });

    return lineChart(container, {
      id: 'ssa-' + Date.now(),
      title: opts.title || 'Gillespie SSA — Simulación Estocástica',
      xLabel: 'Tiempo',
      yLabel: 'Moléculas',
      xData: allResults[0]?.timePoints || [],
      series: combinedSeries,
      height: opts.height || 350,
    });
  }


  // ──────────────────────────────────────────────────────────────────
  // §5  Utility functions
  // ──────────────────────────────────────────────────────────────────

  /**
   * Destroy all chart instances
   */
  function destroyAll() {
    for (const [canvas] of Array.from(chartInstances.entries())) {
      destroyChart(canvas);
    }
  }

  function resizeAll() {
    for (const [, chart] of chartInstances.entries()) {
      try { chart.resize(); } catch (_) {}
    }
  }

  /**
   * Update data on an existing chart
   * @param {string} canvasId - Canvas ID
   * @param {Array<number>} newData - New data array for the first dataset
   */
  function updateData(canvasId, newData) {
    const entry = getChart(canvasId);
    if (!entry) return;
    entry.chart.data.datasets[0].data = newData;
    entry.chart.update('none'); // no animation for live updates
  }

  /**
   * Export chart as PNG data URL
   * @param {string} canvasId
   * @returns {string} Data URL
   */
  function exportPNG(canvasId) {
    const entry = getChart(canvasId);
    if (!entry) return null;
    return entry.chart.toBase64Image();
  }


  // ──────────────────────────────────────────────────────────────────
  // PUBLIC API
  // ──────────────────────────────────────────────────────────────────
  const lifecycle = {
    registerChart,
    destroyChart,
    destroyChartsIn,
    destroyAllCharts: destroyAll,
    resizeAllCharts: resizeAll,
  };

  window.ChartLifecycle = lifecycle;

  return {
    // Core chart types
    lineChart,
    barChart,
    scatterPlot,
    // Biology-specific
    growthCurve,
    odePlot,
    doseResponse,
    aaCompositionChart,
    gillespieSSA,
    // Utilities
    registerChart,
    destroyChart,
    destroyChartsIn,
    destroyAll,
    resizeAll,
    updateData,
    exportPNG,
    getCanvas,
    // Constants
    COLORS,
  };

})();
