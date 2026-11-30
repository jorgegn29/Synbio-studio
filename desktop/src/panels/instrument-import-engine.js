window.InstrumentImportEngine = (() => {
  'use strict';

  const LADDER_PRESETS = {
    '100bp': [3000, 2000, 1500, 1200, 1000, 900, 800, 700, 600, 500, 400, 300, 200, 100],
    '1kb-plus': [10000, 8000, 6000, 5000, 4000, 3000, 2000, 1500, 1000, 750, 500, 250],
    'low-range': [1000, 900, 800, 700, 600, 500, 400, 300, 200, 100, 75, 50],
  };

  function _uuid() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return `inst-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function _escapeHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _detectDelimiter(text) {
    const sample = String(text || '').split(/\r?\n/).slice(0, 16).join('\n');
    const tabs = (sample.match(/\t/g) || []).length;
    const semis = (sample.match(/;/g) || []).length;
    const commas = (sample.match(/,/g) || []).length;
    if (tabs > commas && tabs > semis) return '\t';
    if (semis > commas) return ';';
    return ',';
  }

  function _parseDelimited(text) {
    const delim = _detectDelimiter(text);
    const rows = [];
    let field = '';
    let row = [];
    let quoted = false;
    const src = String(text || '').replace(/\r\n/g, '\n');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (quoted) {
        if (ch === '"' && src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else if (ch === '"') {
          quoted = false;
        } else {
          field += ch;
        }
        continue;
      }
      if (ch === '"') {
        quoted = true;
      } else if (ch === delim) {
        row.push(field.trim());
        field = '';
      } else if (ch === '\n') {
        row.push(field.trim());
        if (row.some(cell => cell !== '')) rows.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
    if (field || row.length) {
      row.push(field.trim());
      if (row.some(cell => cell !== '')) rows.push(row);
    }
    return rows;
  }

  function _toNumber(value) {
    if (value == null) return null;
    const clean = String(value).trim().replace(/,/g, '.');
    if (!clean || /^na|nan|over|\*+$/i.test(clean)) return null;
    const num = Number(clean);
    return Number.isFinite(num) ? num : null;
  }

  function _quantiles(values) {
    if (!values.length) return { min: 0, max: 0, q1: 0, median: 0, q3: 0 };
    const sorted = values.slice().sort((a, b) => a - b);
    const pick = p => sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p)))];
    return { min: sorted[0], max: sorted[sorted.length - 1], q1: pick(0.25), median: pick(0.5), q3: pick(0.75) };
  }

  function _mean(values) {
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
  }

  function _std(values) {
    if (values.length < 2) return 0;
    const mean = _mean(values);
    const variance = values.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (values.length - 1);
    return Math.sqrt(Math.max(variance, 0));
  }

  function _movingAverage(values, radius) {
    const out = new Array(values.length).fill(0);
    for (let i = 0; i < values.length; i++) {
      let total = 0;
      let count = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
        total += values[j];
        count += 1;
      }
      out[i] = count ? total / count : 0;
    }
    return out;
  }

  function _findPeaks(values, minHeight, minDistance) {
    const peaks = [];
    let lastAccepted = -Infinity;
    for (let i = 1; i < values.length - 1; i++) {
      if (values[i] < minHeight) continue;
      if (values[i] >= values[i - 1] && values[i] >= values[i + 1]) {
        if (i - lastAccepted < minDistance && peaks.length) {
          if (values[i] > values[peaks[peaks.length - 1]]) peaks[peaks.length - 1] = i;
        } else {
          peaks.push(i);
          lastAccepted = i;
        }
      }
    }
    return peaks;
  }

  function _readAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error('No se pudo leer el archivo.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsText(file);
    });
  }

  function _readAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error('No se pudo leer el archivo binario.'));
      reader.onload = () => resolve(reader.result);
      reader.readAsArrayBuffer(file);
    });
  }

  function _readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error || new Error('No se pudo cargar la imagen.'));
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(file);
    });
  }

  function _loadImage(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo decodificar la imagen.'));
      img.src = dataUrl;
    });
  }

  function _fitLinear(xs, ys) {
    if (xs.length !== ys.length || xs.length < 2) return null;
    const n = xs.length;
    const sx = xs.reduce((a, b) => a + b, 0);
    const sy = ys.reduce((a, b) => a + b, 0);
    const sxy = xs.reduce((sum, x, idx) => sum + x * ys[idx], 0);
    const sx2 = xs.reduce((sum, x) => sum + x * x, 0);
    const denom = (n * sx2) - (sx * sx);
    if (!denom) return null;
    const slope = ((n * sxy) - (sx * sy)) / denom;
    const intercept = (sy - (slope * sx)) / n;
    const meanY = sy / n;
    const ssTot = ys.reduce((sum, y) => sum + ((y - meanY) ** 2), 0);
    const ssRes = ys.reduce((sum, y, idx) => {
      const pred = (slope * xs[idx]) + intercept;
      return sum + ((y - pred) ** 2);
    }, 0);
    return { slope, intercept, r2: ssTot ? 1 - (ssRes / ssTot) : 1 };
  }

  function _downloadCanvasUrl(canvas) {
    return canvas.toDataURL('image/png');
  }

  function _renderLineChart({ title, xLabel, yLabel, xValues, series }) {
    const canvas = document.createElement('canvas');
    canvas.width = 980;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    const pad = { left: 70, right: 24, top: 40, bottom: 52 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;
    const xMin = Math.min(...xValues);
    const xMax = Math.max(...xValues);
    const yVals = series.flatMap(item => item.points.map(point => point.y));
    const yMin = Math.min(...yVals);
    const yMax = Math.max(...yVals);
    const scaleX = value => pad.left + ((value - xMin) / Math.max(1e-9, xMax - xMin || 1)) * plotW;
    const scaleY = value => pad.top + plotH - ((value - yMin) / Math.max(1e-9, yMax - yMin || 1)) * plotH;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const y = pad.top + (plotH * i / 5);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const x = pad.left + (plotW * i / 6);
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + plotH);
      ctx.stroke();
    }
    ctx.strokeStyle = '#8b949e';
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);
    ctx.fillStyle = '#f0f6fc';
    ctx.font = '600 16px Segoe UI';
    ctx.fillText(title || 'Serie instrumental', pad.left, 24);
    ctx.fillStyle = '#8b949e';
    ctx.font = '12px Segoe UI';
    ctx.fillText(xLabel || 'X', pad.left + plotW / 2 - 12, canvas.height - 12);
    ctx.save();
    ctx.translate(18, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel || 'Y', 0, 0);
    ctx.restore();

    series.forEach((serie, idx) => {
      ctx.strokeStyle = serie.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      serie.points.forEach((point, pointIndex) => {
        const x = scaleX(point.x);
        const y = scaleY(point.y);
        if (pointIndex === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.fillStyle = serie.color;
      ctx.fillRect(pad.left + idx * 150, 30, 18, 6);
      ctx.fillStyle = '#c9d1d9';
      ctx.fillText(serie.label, pad.left + idx * 150 + 24, 37);
    });
    return _downloadCanvasUrl(canvas);
  }

  function _renderHeatmapPlate(read) {
    const wells = Object.entries(read.data || {});
    const canvas = document.createElement('canvas');
    canvas.width = 700;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#f0f6fc';
    ctx.font = '600 15px Segoe UI';
    ctx.fillText('Heatmap de absorbancia / señal', 32, 28);
    const rows = 'ABCDEFGHIJKLMNOP'.slice(0, read.rows || 8).split('');
    const cols = Array.from({ length: read.cols || 12 }, (_, idx) => idx + 1);
    const values = wells.map(([, value]) => value).filter(value => Number.isFinite(value));
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 1;
    const cellW = 44;
    const cellH = 24;
    const originX = 64;
    const originY = 60;
    cols.forEach((col, idx) => {
      ctx.fillStyle = '#8b949e';
      ctx.fillText(String(col), originX + idx * cellW + 14, originY - 12);
    });
    rows.forEach((row, ridx) => {
      ctx.fillStyle = '#8b949e';
      ctx.fillText(row, originX - 24, originY + ridx * cellH + 16);
      cols.forEach((col, cidx) => {
        const well = `${row}${col}`;
        const value = read.data?.[well];
        const t = Number.isFinite(value) ? ((value - min) / Math.max(1e-9, max - min || 1)) : 0;
        const r = Math.round(39 + (216 * t));
        const g = Math.round(91 + (108 * (1 - t)));
        const b = Math.round(245 - (165 * t));
        ctx.fillStyle = Number.isFinite(value) ? `rgb(${r},${g},${b})` : '#161b22';
        ctx.fillRect(originX + cidx * cellW, originY + ridx * cellH, cellW - 4, cellH - 4);
      });
    });
    return _downloadCanvasUrl(canvas);
  }

  function _looksLikePlateGrid(text) {
    return /(^|\n)\s*[,;\t]\s*1\s*[,;\t]\s*2\s*[,;\t]\s*3/m.test(text || '');
  }

  function parseSpectrophotometerCsvText(text, fileName) {
    if (_looksLikePlateGrid(text) && window.PlateReaderEngine?.parseTecanCSV) {
      const parsed = window.PlateReaderEngine.parseTecanCSV(text);
      const firstRead = parsed.reads?.[0] || { data: {}, rows: 8, cols: 12 };
      const allValues = Object.values(firstRead.data || {}).filter(value => Number.isFinite(value));
      const summary = {
        wells: Object.keys(firstRead.data || {}).length,
        min: allValues.length ? Math.min(...allValues) : 0,
        max: allValues.length ? Math.max(...allValues) : 0,
        mean: allValues.length ? _mean(allValues) : 0,
      };
      return {
        id: _uuid(),
        type: 'spectrophotometer',
        title: parsed.label || parsed.mode || fileName || 'Lectura espectrofotométrica',
        sourceFileName: fileName || 'dataset.csv',
        created_at: new Date().toISOString(),
        payload: {
          mode: 'plate-grid',
          instrument: parsed.instrument,
          wavelength: parsed.wavelength,
          reads: parsed.reads,
          summary,
        },
        previewFigure: {
          kind: 'heatmap',
          dataUrl: _renderHeatmapPlate(firstRead),
          caption: `Mapa de placa ${parsed.instrument || 'TECAN'}${parsed.wavelength ? ` a ${parsed.wavelength}` : ''}`,
        },
      };
    }

    const rows = _parseDelimited(text);
    if (rows.length < 2) throw new Error('El CSV no tiene suficientes filas para análisis instrumental.');
    const header = rows[0];
    const dataRows = rows.slice(1);
    const numericScores = header.map((_, idx) => dataRows.filter(row => _toNumber(row[idx]) != null).length);
    const xIndex = numericScores.findIndex((score, idx) => score >= Math.max(3, dataRows.length * 0.6) && /time|sec|min|hour|nm|wave|wl|cycle|temp|temperature|x/i.test(header[idx] || ''));
    const resolvedX = xIndex >= 0 ? xIndex : numericScores.findIndex(score => score >= Math.max(3, dataRows.length * 0.6));
    const seriesIndexes = header.map((label, idx) => ({ idx, label, score: numericScores[idx] }))
      .filter(item => item.idx !== resolvedX && item.score >= Math.max(3, dataRows.length * 0.6));
    if (resolvedX < 0 || !seriesIndexes.length) throw new Error('No se detectaron columnas numéricas suficientes para graficar el CSV.');

    const points = dataRows.map(row => ({
      x: _toNumber(row[resolvedX]),
      values: seriesIndexes.map(item => _toNumber(row[item.idx])),
    })).filter(item => item.x != null && item.values.some(value => value != null));
    const palette = ['#58a6ff', '#3fb950', '#ffa657', '#ff7b72', '#d2a8ff', '#79c0ff'];
    const series = seriesIndexes.map((item, idx) => ({
      label: item.label || `Serie ${idx + 1}`,
      color: palette[idx % palette.length],
      points: points.filter(point => point.values[idx] != null).map(point => ({ x: point.x, y: point.values[idx] })),
    })).filter(item => item.points.length > 1);
    const xValues = points.map(point => point.x);
    const flattened = series.flatMap(item => item.points.map(point => point.y));
    const summary = {
      rows: points.length,
      series: series.length,
      xMin: Math.min(...xValues),
      xMax: Math.max(...xValues),
      yStats: _quantiles(flattened),
    };
    return {
      id: _uuid(),
      type: 'spectrophotometer',
      title: fileName || 'Dataset espectrofotométrico',
      sourceFileName: fileName || 'dataset.csv',
      created_at: new Date().toISOString(),
      payload: {
        mode: 'series',
        xLabel: header[resolvedX] || 'X',
        yLabel: series.length === 1 ? series[0].label : 'Signal',
        rows: points,
        series,
        summary,
      },
      previewFigure: {
        kind: 'line-chart',
        dataUrl: _renderLineChart({ title: fileName || 'Spectrophotometer CSV', xLabel: header[resolvedX] || 'X', yLabel: 'Signal', xValues, series }),
        caption: `Gráfica automática a partir de ${series.length} serie(s) numérica(s).`,
      },
    };
  }

  async function importSpectrophotometerCsv(file) {
    const text = await _readAsText(file);
    return parseSpectrophotometerCsvText(text, file.name);
  }

  function _extractImageMatrix(imageData) {
    const { width, height, data } = imageData;
    const matrix = Array.from({ length: height }, () => new Float32Array(width));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const gray = (0.299 * data[idx]) + (0.587 * data[idx + 1]) + (0.114 * data[idx + 2]);
        matrix[y][x] = 255 - gray;
      }
    }
    return matrix;
  }

  function _detectGelLanes(matrix) {
    const height = matrix.length;
    const width = matrix[0]?.length || 0;
    const scores = new Array(width).fill(0);
    for (let x = 0; x < width; x++) {
      let total = 0;
      for (let y = 0; y < height; y++) total += matrix[y][x];
      scores[x] = total / Math.max(height, 1);
    }
    const smooth = _movingAverage(scores, Math.max(3, Math.floor(width / 120)));
    const threshold = _mean(smooth) + (_std(smooth) * 0.35);
    const lanes = [];
    let start = null;
    for (let x = 0; x < smooth.length; x++) {
      if (smooth[x] >= threshold && start == null) start = x;
      if ((smooth[x] < threshold || x === smooth.length - 1) && start != null) {
        const end = smooth[x] < threshold ? x - 1 : x;
        if (end - start >= Math.max(10, Math.floor(width / 40))) {
          lanes.push({ x0: start, x1: end, center: (start + end) / 2 });
        }
        start = null;
      }
    }
    return lanes;
  }

  function _detectLaneBands(matrix, lane) {
    const width = matrix[0]?.length || 0;
    const laneScores = new Array(matrix.length).fill(0);
    const x0 = Math.max(0, Math.floor(lane.x0));
    const x1 = Math.min(width - 1, Math.ceil(lane.x1));
    for (let y = 0; y < matrix.length; y++) {
      let total = 0;
      for (let x = x0; x <= x1; x++) total += matrix[y][x];
      laneScores[y] = total / Math.max(1, x1 - x0 + 1);
    }
    const smooth = _movingAverage(laneScores, Math.max(2, Math.floor(matrix.length / 160)));
    const threshold = _mean(smooth) + (_std(smooth) * 0.65);
    const peaks = _findPeaks(smooth, threshold, Math.max(8, Math.floor(matrix.length / 48)));
    return peaks.map((y, idx) => ({ id: `${idx + 1}`, y, score: smooth[y], sizeBp: null }));
  }

  function _annotateGelImage(image, lanes, ladderLaneIndex, calibration) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    lanes.forEach((lane, idx) => {
      ctx.strokeStyle = idx === ladderLaneIndex ? '#3fb950' : '#58a6ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(lane.x0, 4, lane.x1 - lane.x0, image.height - 8);
      ctx.fillStyle = idx === ladderLaneIndex ? '#3fb950' : '#58a6ff';
      ctx.font = '12px Segoe UI';
      ctx.fillText(`L${idx + 1}`, lane.x0 + 4, 16);
      lane.bands.forEach(band => {
        ctx.beginPath();
        ctx.arc((lane.x0 + lane.x1) / 2, band.y, 4, 0, Math.PI * 2);
        ctx.fill();
        if (band.sizeBp) {
          ctx.fillStyle = '#f0f6fc';
          ctx.fillText(`${Math.round(band.sizeBp)} bp`, lane.x1 + 8, band.y + 4);
          ctx.fillStyle = idx === ladderLaneIndex ? '#3fb950' : '#58a6ff';
        }
      });
    });
    if (calibration) {
      ctx.fillStyle = '#111827cc';
      ctx.fillRect(8, image.height - 34, 170, 24);
      ctx.fillStyle = '#f0f6fc';
      ctx.font = '12px Segoe UI';
      ctx.fillText(`Calibración ladder R² ${calibration.r2.toFixed(3)}`, 16, image.height - 18);
    }
    return _downloadCanvasUrl(canvas);
  }

  async function analyzeGelImage(file, options = {}) {
    const dataUrl = await _readAsDataUrl(file);
    const image = await _loadImage(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const matrix = _extractImageMatrix(imageData);
    const lanes = _detectGelLanes(matrix).map(lane => ({ ...lane, bands: _detectLaneBands(matrix, lane) }));
    if (!lanes.length) throw new Error('No se detectaron carriles en la imagen del gel.');
    const ladderLaneIndex = typeof options.ladderLaneIndex === 'number'
      ? Math.max(0, Math.min(lanes.length - 1, options.ladderLaneIndex))
      : lanes.reduce((bestIdx, lane, idx, all) => lane.bands.length > all[bestIdx].bands.length ? idx : bestIdx, 0);
    const markerSet = LADDER_PRESETS[options.markerSet || '100bp'] || LADDER_PRESETS['100bp'];
    const ladderBands = lanes[ladderLaneIndex].bands.slice().sort((a, b) => a.y - b.y);
    const standards = markerSet.slice(0, ladderBands.length);
    const calibration = _fitLinear(ladderBands.slice(0, standards.length).map(item => item.y), standards.map(value => Math.log10(value)));
    lanes.forEach((lane, idx) => {
      lane.bands = lane.bands.sort((a, b) => a.y - b.y).map((band, bandIdx) => {
        const sizeBp = calibration ? (10 ** ((calibration.slope * band.y) + calibration.intercept)) : null;
        return { ...band, label: `L${idx + 1}-B${bandIdx + 1}`, sizeBp };
      });
    });
    const previewDataUrl = _annotateGelImage(image, lanes, ladderLaneIndex, calibration);
    return {
      id: _uuid(),
      type: 'gel',
      title: file.name || 'Gel de agarosa',
      sourceFileName: file.name || 'gel-image',
      created_at: new Date().toISOString(),
      payload: {
        imageDataUrl: dataUrl,
        ladderLaneIndex,
        markerSet: options.markerSet || '100bp',
        lanes,
        calibration,
        totalBands: lanes.reduce((sum, lane) => sum + lane.bands.length, 0),
      },
      previewFigure: {
        kind: 'annotated-gel',
        dataUrl: previewDataUrl,
        caption: 'Detección por visión computacional de carriles y bandas con calibración frente a ladder.',
      },
    };
  }

  async function recalibrateGelItem(item, options = {}) {
    const dataUrl = item?.payload?.imageDataUrl;
    const lanes = (item?.payload?.lanes || []).map(lane => ({
      ...lane,
      bands: (lane.bands || []).map(band => ({ ...band })),
    }));
    if (!dataUrl || !lanes.length) throw new Error('No hay imagen o bandas previas para recalibrar el gel.');
    const ladderLaneIndex = typeof options.ladderLaneIndex === 'number'
      ? Math.max(0, Math.min(lanes.length - 1, options.ladderLaneIndex))
      : Number(item.payload.ladderLaneIndex || 0);
    const markerSet = LADDER_PRESETS[options.markerSet || item.payload.markerSet || '100bp'] || LADDER_PRESETS['100bp'];
    const ladderBands = lanes[ladderLaneIndex].bands.slice().sort((a, b) => a.y - b.y);
    const standards = markerSet.slice(0, ladderBands.length);
    const calibration = _fitLinear(ladderBands.slice(0, standards.length).map(band => band.y), standards.map(value => Math.log10(value)));
    lanes.forEach((lane, idx) => {
      lane.bands = lane.bands.sort((a, b) => a.y - b.y).map((band, bandIdx) => ({
        ...band,
        label: `L${idx + 1}-B${bandIdx + 1}`,
        sizeBp: calibration ? (10 ** ((calibration.slope * band.y) + calibration.intercept)) : null,
      }));
    });
    const image = await _loadImage(dataUrl);
    item.payload.lanes = lanes;
    item.payload.ladderLaneIndex = ladderLaneIndex;
    item.payload.markerSet = options.markerSet || item.payload.markerSet || '100bp';
    item.payload.calibration = calibration;
    item.payload.totalBands = lanes.reduce((sum, lane) => sum + lane.bands.length, 0);
    item.previewFigure = {
      kind: 'annotated-gel',
      dataUrl: _annotateGelImage(image, lanes, ladderLaneIndex, calibration),
      caption: 'Detección por visión computacional de carriles y bandas con calibración frente a ladder.',
    };
    return item;
  }

  function _abifEntry(view, offset) {
    const name = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    return {
      name,
      number: view.getUint32(offset + 4, false),
      elementType: view.getUint16(offset + 8, false),
      elementSize: view.getUint16(offset + 10, false),
      elementCount: view.getUint32(offset + 12, false),
      dataSize: view.getUint32(offset + 16, false),
      dataOffset: view.getUint32(offset + 20, false),
      dataHandle: view.getUint32(offset + 24, false),
      offset,
    };
  }

  function _abifData(buffer, entry) {
    const start = entry.dataSize <= 4 ? entry.offset + 20 : entry.dataOffset;
    return buffer.slice(start, start + entry.dataSize);
  }

  function _abifAscii(buffer, entry) {
    const bytes = new Uint8Array(_abifData(buffer, entry));
    return new TextDecoder('ascii').decode(bytes).replace(/\0+$/, '');
  }

  function _abifNumberArray(buffer, entry) {
    const raw = _abifData(buffer, entry);
    const view = new DataView(raw);
    const out = [];
    for (let i = 0; i < entry.elementCount; i++) {
      const offset = i * entry.elementSize;
      if (offset + entry.elementSize > raw.byteLength) break;
      if (entry.elementSize === 2) out.push(view.getUint16(offset, false));
      else if (entry.elementSize === 4) out.push(view.getUint32(offset, false));
      else out.push(view.getUint8(offset));
    }
    return out;
  }

  function parseAb1ArrayBuffer(buffer) {
    const view = new DataView(buffer);
    const magic = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
    if (magic !== 'ABIF') throw new Error('El archivo no es un trazado AB1/ABIF válido.');
    const root = _abifEntry(view, 6);
    const entries = [];
    for (let i = 0; i < root.elementCount; i++) entries.push(_abifEntry(view, root.dataOffset + (i * 28)));
    const map = new Map(entries.map(entry => [`${entry.name}:${entry.number}`, entry]));

    const baseOrder = (_abifAscii(buffer, map.get('FWO_:1')) || 'GATC').slice(0, 4);
    const sequence = _abifAscii(buffer, map.get('PBAS:1') || map.get('PBAS:2'));
    const positions = _abifNumberArray(buffer, map.get('PLOC:1') || map.get('PLOC:2'));
    const rawTraces = [9, 10, 11, 12].map(num => _abifNumberArray(buffer, map.get(`DATA:${num}`)));
    const traceByBase = {};
    for (let i = 0; i < baseOrder.length; i++) traceByBase[baseOrder[i]] = rawTraces[i] || [];
    const traceLength = Math.max(...Object.values(traceByBase).map(values => values.length), 0);

    return {
      sequence,
      positions,
      baseOrder,
      traces: {
        A: traceByBase.A || [],
        C: traceByBase.C || [],
        G: traceByBase.G || [],
        T: traceByBase.T || [],
      },
      traceLength,
    };
  }

  function _needlemanWunsch(observed, expected) {
    const a = String(observed || '').toUpperCase().replace(/[^ACGTN]/g, '');
    const b = String(expected || '').toUpperCase().replace(/[^ACGTN]/g, '');
    if (!a || !b) return null;
    const rows = a.length + 1;
    const cols = b.length + 1;
    const score = Array.from({ length: rows }, () => new Int16Array(cols));
    const trace = Array.from({ length: rows }, () => new Uint8Array(cols));
    for (let i = 1; i < rows; i++) { score[i][0] = -2 * i; trace[i][0] = 1; }
    for (let j = 1; j < cols; j++) { score[0][j] = -2 * j; trace[0][j] = 2; }
    for (let i = 1; i < rows; i++) {
      for (let j = 1; j < cols; j++) {
        const diag = score[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 2 : -1);
        const up = score[i - 1][j] - 2;
        const left = score[i][j - 1] - 2;
        let best = diag;
        let dir = 0;
        if (up > best) { best = up; dir = 1; }
        if (left > best) { best = left; dir = 2; }
        score[i][j] = best;
        trace[i][j] = dir;
      }
    }
    let i = a.length;
    let j = b.length;
    let alignedA = '';
    let alignedB = '';
    while (i > 0 || j > 0) {
      const dir = trace[i][j];
      if (i > 0 && j > 0 && dir === 0) {
        alignedA = a[i - 1] + alignedA;
        alignedB = b[j - 1] + alignedB;
        i -= 1;
        j -= 1;
      } else if (i > 0 && (j === 0 || dir === 1)) {
        alignedA = a[i - 1] + alignedA;
        alignedB = '-' + alignedB;
        i -= 1;
      } else {
        alignedA = '-' + alignedA;
        alignedB = b[j - 1] + alignedB;
        j -= 1;
      }
    }
    const mismatches = [];
    let matches = 0;
    for (let idx = 0; idx < alignedA.length; idx++) {
      if (alignedA[idx] === alignedB[idx]) matches += 1;
      else mismatches.push({ index: idx, observed: alignedA[idx], expected: alignedB[idx] });
    }
    return {
      observedAligned: alignedA,
      expectedAligned: alignedB,
      mismatches,
      identity: alignedA.length ? matches / alignedA.length : 0,
    };
  }

  function _renderChromatogram(parsed, alignment) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    const pad = { left: 24, right: 24, top: 28, bottom: 60 };
    const plotW = canvas.width - pad.left - pad.right;
    const plotH = canvas.height - pad.top - pad.bottom;
    const traces = parsed.traces;
    const maxSignal = Math.max(1, ...Object.values(traces).flat().filter(Number.isFinite));
    const toX = value => pad.left + (value / Math.max(1, parsed.traceLength - 1)) * plotW;
    const toY = value => pad.top + plotH - (value / maxSignal) * plotH;
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#30363d';
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);
    const colors = { A: '#3fb950', C: '#58a6ff', G: '#f0f6fc', T: '#ff7b72' };
    ['A', 'C', 'G', 'T'].forEach(base => {
      const trace = traces[base] || [];
      ctx.strokeStyle = colors[base];
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      trace.forEach((value, idx) => {
        const x = toX(idx);
        const y = toY(value);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    });
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    parsed.positions.forEach((pos, idx) => {
      if (pos == null || idx >= parsed.sequence.length) return;
      const base = parsed.sequence[idx];
      const x = toX(pos);
      const mismatch = alignment?.mismatches?.find(item => item.index === idx);
      if (mismatch) {
        ctx.fillStyle = '#d29922';
        ctx.fillRect(x - 5, pad.top - 16, 10, 14);
      }
      ctx.fillStyle = colors[base] || '#c9d1d9';
      ctx.fillText(base, x, canvas.height - 18);
    });
    ctx.fillStyle = '#f0f6fc';
    ctx.font = '600 15px Segoe UI';
    ctx.textAlign = 'left';
    ctx.fillText('Cromatograma Sanger (.ab1)', pad.left, 20);
    return _downloadCanvasUrl(canvas);
  }

  async function importAb1(file, expectedSequence = '') {
    const buffer = await _readAsArrayBuffer(file);
    const parsed = parseAb1ArrayBuffer(buffer);
    const alignment = expectedSequence ? _needlemanWunsch(parsed.sequence, expectedSequence) : null;
    return {
      id: _uuid(),
      type: 'sanger',
      title: file.name || 'Sanger trace',
      sourceFileName: file.name || 'trace.ab1',
      created_at: new Date().toISOString(),
      payload: {
        expectedSequence: expectedSequence || '',
        observedSequence: parsed.sequence,
        positions: parsed.positions,
        traces: parsed.traces,
        traceLength: parsed.traceLength,
        alignment,
      },
      previewFigure: {
        kind: 'chromatogram',
        dataUrl: _renderChromatogram(parsed, alignment),
        caption: alignment
          ? `Alineación global frente a la secuencia esperada. Identidad ${(alignment.identity * 100).toFixed(1)}%.`
          : 'Cromatograma importado; añade secuencia esperada para alinear.',
      },
    };
  }

  function realignAb1(item, expectedSequence) {
    const parsed = {
      sequence: item.payload.observedSequence,
      positions: item.payload.positions,
      traces: item.payload.traces,
      traceLength: item.payload.traceLength,
    };
    const alignment = expectedSequence ? _needlemanWunsch(parsed.sequence, expectedSequence) : null;
    item.payload.expectedSequence = expectedSequence || '';
    item.payload.alignment = alignment;
    item.previewFigure = {
      kind: 'chromatogram',
      dataUrl: _renderChromatogram(parsed, alignment),
      caption: alignment
        ? `Alineación global frente a la secuencia esperada. Identidad ${(alignment.identity * 100).toFixed(1)}%.`
        : 'Cromatograma importado; añade secuencia esperada para alinear.',
    };
    return item;
  }

  function _parseDilution(value) {
    const text = String(value || '').trim();
    if (!text) return null;
    const sci = text.match(/^10\s*\^\s*(-?\d+)$/i) || text.match(/^1e(-?\d+)$/i);
    if (sci) return 10 ** Number(sci[1]);
    const ratio = text.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
    if (ratio) return Number(ratio[1]) / Number(ratio[2]);
    const num = _toNumber(text);
    if (num == null) return null;
    if (num > 1) return 1 / num;
    return num;
  }

  function _parseVolumeMl(value, headerName) {
    const numeric = _toNumber(value);
    if (numeric == null) return null;
    const label = String(headerName || '').toLowerCase();
    if (/ul|µl/.test(label)) return numeric / 1000;
    if (/ml/.test(label)) return numeric;
    return numeric > 1 ? numeric / 1000 : numeric;
  }

  function _renderCfuChart(rows) {
    const grouped = new Map();
    rows.forEach(row => {
      const key = row.dilutionLabel || String(row.dilutionFraction);
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(row.cfuPerMl);
    });
    const labels = Array.from(grouped.keys());
    const series = [{
      label: 'CFU/mL',
      color: '#58a6ff',
      points: labels.map((label, idx) => ({ x: idx, y: _mean(grouped.get(label)) })),
    }];
    return _renderLineChart({ title: 'CFU/mL por dilución', xLabel: 'Dilución', yLabel: 'CFU/mL', xValues: series[0].points.map(point => point.x), series });
  }

  function parseCfuCsvText(text, fileName) {
    const rows = _parseDelimited(text);
    if (rows.length < 2) throw new Error('El CSV de CFU necesita cabecera y al menos una fila.');
    const header = rows[0].map(cell => cell.toLowerCase());
    const idxDilution = header.findIndex(cell => /dilution|diluci|factor/.test(cell));
    const idxColonies = header.findIndex(cell => /colon|count|cfu/.test(cell));
    const idxVolume = header.findIndex(cell => /volume|plated|plaque|plate.*vol|ul|µl|ml/.test(cell));
    if (idxDilution < 0 || idxColonies < 0 || idxVolume < 0) throw new Error('La tabla debe incluir columnas de dilución, colonias y volumen sembrado.');
    const parsedRows = rows.slice(1).map((row, rowIndex) => {
      const dilutionFraction = _parseDilution(row[idxDilution]);
      const colonies = _toNumber(row[idxColonies]);
      const volumeMl = _parseVolumeMl(row[idxVolume], rows[0][idxVolume]);
      if (!(dilutionFraction > 0) || colonies == null || !(volumeMl > 0)) return null;
      return {
        id: rowIndex + 1,
        dilutionLabel: row[idxDilution],
        dilutionFraction,
        colonies,
        volumeMl,
        cfuPerMl: colonies / (dilutionFraction * volumeMl),
      };
    }).filter(Boolean);
    if (!parsedRows.length) throw new Error('No se pudieron calcular CFU/mL a partir del archivo.');
    const values = parsedRows.map(row => row.cfuPerMl);
    return {
      id: _uuid(),
      type: 'cfu',
      title: fileName || 'Conteo CFU',
      sourceFileName: fileName || 'cfu.csv',
      created_at: new Date().toISOString(),
      payload: {
        rows: parsedRows,
        summary: {
          mean: _mean(values),
          stdev: _std(values),
          cv: _mean(values) ? _std(values) / _mean(values) : 0,
          min: Math.min(...values),
          max: Math.max(...values),
        },
      },
      previewFigure: {
        kind: 'cfu-chart',
        dataUrl: _renderCfuChart(parsedRows),
        caption: 'CFU/mL calculado a partir de dilución y volumen sembrado.',
      },
    };
  }

  async function importCfuCsv(file) {
    const text = await _readAsText(file);
    return parseCfuCsvText(text, file.name);
  }

  function renderInstrumentSummaryHtml(item) {
    if (!item) return '<p class="lnb-muted">Sin análisis instrumental seleccionado.</p>';
    if (item.type === 'spectrophotometer') {
      const summary = item.payload.summary || {};
      return `
        <div class="lnb-inst-summary-grid">
          <div class="lnb-inst-card"><span>Modo</span><strong>${_escapeHtml(item.payload.mode)}</strong></div>
          <div class="lnb-inst-card"><span>Archivo</span><strong>${_escapeHtml(item.sourceFileName)}</strong></div>
          <div class="lnb-inst-card"><span>Series / wells</span><strong>${_escapeHtml(String(summary.series || summary.wells || 0))}</strong></div>
          <div class="lnb-inst-card"><span>Rango señal</span><strong>${_escapeHtml(`${Number(summary.yStats?.min ?? summary.min ?? 0).toFixed(3)} → ${Number(summary.yStats?.max ?? summary.max ?? 0).toFixed(3)}`)}</strong></div>
        </div>`;
    }
    if (item.type === 'gel') {
      const calibration = item.payload.calibration;
      return `
        <div class="lnb-inst-summary-grid">
          <div class="lnb-inst-card"><span>Carriles</span><strong>${_escapeHtml(String(item.payload.lanes.length))}</strong></div>
          <div class="lnb-inst-card"><span>Bandas</span><strong>${_escapeHtml(String(item.payload.totalBands))}</strong></div>
          <div class="lnb-inst-card"><span>Ladder</span><strong>${_escapeHtml(`Lane ${item.payload.ladderLaneIndex + 1} · ${item.payload.markerSet}`)}</strong></div>
          <div class="lnb-inst-card"><span>R² calibración</span><strong>${_escapeHtml(calibration ? calibration.r2.toFixed(3) : 'n/a')}</strong></div>
        </div>`;
    }
    if (item.type === 'sanger') {
      const alignment = item.payload.alignment;
      return `
        <div class="lnb-inst-summary-grid">
          <div class="lnb-inst-card"><span>Bases llamadas</span><strong>${_escapeHtml(String(item.payload.observedSequence.length))}</strong></div>
          <div class="lnb-inst-card"><span>Secuencia esperada</span><strong>${_escapeHtml(String(item.payload.expectedSequence?.length || 0))}</strong></div>
          <div class="lnb-inst-card"><span>Identidad</span><strong>${_escapeHtml(alignment ? `${(alignment.identity * 100).toFixed(1)}%` : 'sin alinear')}</strong></div>
          <div class="lnb-inst-card"><span>Mismatches</span><strong>${_escapeHtml(alignment ? String(alignment.mismatches.length) : '0')}</strong></div>
        </div>`;
    }
    const summary = item.payload.summary || {};
    return `
      <div class="lnb-inst-summary-grid">
        <div class="lnb-inst-card"><span>Replicados</span><strong>${_escapeHtml(String(item.payload.rows.length))}</strong></div>
        <div class="lnb-inst-card"><span>Media</span><strong>${_escapeHtml(summary.mean ? summary.mean.toExponential(3) : '0')}</strong></div>
        <div class="lnb-inst-card"><span>Desv. estándar</span><strong>${_escapeHtml(summary.stdev ? summary.stdev.toExponential(3) : '0')}</strong></div>
        <div class="lnb-inst-card"><span>CV</span><strong>${_escapeHtml(summary.cv ? `${(summary.cv * 100).toFixed(1)}%` : '0%')}</strong></div>
      </div>`;
  }

  function listLadderPresets() {
    return Object.keys(LADDER_PRESETS);
  }

  return {
    listLadderPresets,
    importSpectrophotometerCsv,
    parseSpectrophotometerCsvText,
    analyzeGelImage,
    recalibrateGelItem,
    parseAb1ArrayBuffer,
    importAb1,
    realignAb1,
    importCfuCsv,
    parseCfuCsvText,
    renderInstrumentSummaryHtml,
  };
})();