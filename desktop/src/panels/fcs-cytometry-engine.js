/* ============================================================================
   SynBio Studio — Flow Cytometry Engine (fcs-cytometry-engine.js)

   Feature 12.4: Flow Cytometry data analysis & visualization

   §1   FCS Parser (FCS 2.0 / 3.0 / 3.1 — ISAC standard)
   §2   Parameter Extraction & Compensation Matrix
   §3   Scatter Plot Renderer (Canvas 2D, density coloring)
   §4   Lasso Gating (freehand polygon, point-in-polygon winding number)
   §5   Histogram Renderer (fluorescence distributions)
   §6   Gate Statistics (% positive, MFI, median, CV, event counts)
   §7   Multi-gate Hierarchy (parent/child gating, Boolean operations)
   §8   Panel UI (5 tabs: Import | Scatter | Gates | Histogram | Statistics)
   §9   CSS
   §10  Public API

   FCS file format (Flow Cytometry Standard):
   ────────────────────────────────────────────
   HEADER segment    (bytes 0-57):
     FCS2.0 / FCS3.0 / FCS3.1 magic
     Offsets to TEXT, DATA, ANALYSIS segments (ASCII, 8 chars each)

   TEXT segment (key-value pairs delimited by first char):
     $BEGINDATA / $ENDDATA    — DATA segment boundaries
     $MODE                    — L (list), C (correlated), U (uncorrelated)
     $DATATYPE                — I (integer), F (float), D (double), A (ASCII)
     $PAR                     — Number of parameters
     $TOT                     — Total number of events
     $PnN                     — Short name for parameter n (FSC-A, SSC-A, FITC-A…)
     $PnS                     — Stain name for parameter n
     $PnB                     — Bits for parameter n
     $PnR                     — Range for parameter n
     $PnE                     — Amplification for parameter n (f1,f2)
     $PnG                     — Gain for parameter n
     $BYTEORD                 — Byte order (1,2,3,4 = little; 4,3,2,1 = big)
     $SPILLOVER / $COMP       — Compensation matrix

   DATA segment:
     List of N × P values (N = $TOT events, P = $PAR parameters)
     Stored as binary (int/float/double) per $DATATYPE

   ANALYSIS segment (optional):
     Vendor-specific analysis results

   References:
   ────────────
   - FCS 3.1: Spidlen et al. (2010) Cytometry A 77:97–100
   - FCS 3.0: Seamer et al. (1997) Cytometry 28:118–122
   - ISAC: International Society for Advancement of Cytometry
   - Point-in-polygon: Hormann & Agathos (2001) winding number algorithm
   - Compensation: Roederer (2001) Cytometry 45:194–205
   - Gating-ML 2.0: Spidlen et al. (2014) Cytometry A 85:1006–1016
   ============================================================================ */

window.FlowCytometryEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — FCS PARSER (FCS 2.0 / 3.0 / 3.1)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // The FCS binary format stores cytometry data in 3 segments: HEADER, TEXT, DATA.
  // Header always starts with "FCSx.x" followed by byte offsets.
  // TEXT is a delimited key-value map. DATA is binary event matrix.
  //
  // Support: FCS2.0, FCS3.0, FCS3.1
  //   - Integer ($DATATYPE=I): unsigned int, $PnB bits each
  //   - Float ($DATATYPE=F): IEEE 754 single (32-bit)
  //   - Double ($DATATYPE=D): IEEE 754 double (64-bit)
  //   - ASCII ($DATATYPE=A): rare, text-encoded values
  //
  // Byte order: $BYTEORD = "1,2,3,4" (little-endian) or "4,3,2,1" (big-endian)
  //             FCS 2.0 may omit $BYTEORD → default to big-endian (spec).
  //
  // Logarithmic amplification: $PnE = "f1,f2"
  //   If f1 > 0 → channel value = f2 * 10^(f1 * (x / $PnR))
  //   If f1 = 0 → linear scale
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse an FCS file from an ArrayBuffer.
   * Returns { header, text, parameters, events, compensationMatrix }.
   *
   * @param {ArrayBuffer} buffer — Raw FCS file bytes
   * @returns {Object} Parsed FCS data structure
   */
  function parseFCS(buffer) {
    if (!buffer || buffer.byteLength < 58) {
      throw new Error('FCS: Buffer too small (min 58 bytes for header)');
    }

    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    // ── 1a. Parse HEADER segment (first 58 bytes) ────────────
    const magic = _readASCII(bytes, 0, 6).trim();
    if (!/^FCS[23]\.[01]$/.test(magic)) {
      throw new Error(`FCS: Unsupported version "${magic}" (expected FCS2.0, FCS3.0, or FCS3.1)`);
    }

    const version = magic;
    const textStart  = _readOffset(bytes, 10, 18);
    const textEnd    = _readOffset(bytes, 18, 26);
    const dataStart  = _readOffset(bytes, 26, 34);
    const dataEnd    = _readOffset(bytes, 34, 42);
    const analStart  = _readOffset(bytes, 42, 50);
    const analEnd    = _readOffset(bytes, 50, 58);

    _log(`Parsing ${version} — TEXT: ${textStart}-${textEnd}, DATA: ${dataStart}-${dataEnd}`);

    // ── 1b. Parse TEXT segment (delimited key-value pairs) ────
    if (textStart >= textEnd || textEnd > buffer.byteLength) {
      throw new Error('FCS: Invalid TEXT segment offsets');
    }

    const textRaw = _readASCII(bytes, textStart, textEnd + 1);
    const delimiter = textRaw.charAt(0);
    const textKV = _parseTextSegment(textRaw, delimiter);

    // ── 1c. Handle supplemental TEXT ($BEGINSTEXT/$ENDSTEXT in FCS 3.0+) ──
    if (textKV['$BEGINSTEXT'] && textKV['$ENDSTEXT']) {
      const suppStart = parseInt(textKV['$BEGINSTEXT'], 10);
      const suppEnd   = parseInt(textKV['$ENDSTEXT'], 10);
      if (suppStart > 0 && suppEnd > suppStart && suppEnd <= buffer.byteLength) {
        const suppRaw = _readASCII(bytes, suppStart, suppEnd + 1);
        const suppKV = _parseTextSegment(suppRaw, suppRaw.charAt(0));
        Object.assign(textKV, suppKV);
      }
    }

    // ── 1d. Resolve actual DATA offsets ──────────────────────
    // FCS 3.0/3.1: DATA offsets in header may be 0 if >99,999,999 bytes.
    // In that case, use $BEGINDATA/$ENDDATA from TEXT segment.
    let actualDataStart = dataStart;
    let actualDataEnd   = dataEnd;
    if (actualDataStart === 0 && actualDataEnd === 0) {
      actualDataStart = parseInt(textKV['$BEGINDATA'] || '0', 10);
      actualDataEnd   = parseInt(textKV['$ENDDATA'] || '0', 10);
    }

    if (actualDataStart === 0 || actualDataEnd === 0) {
      throw new Error('FCS: Cannot determine DATA segment boundaries');
    }

    // ── 1e. Extract parameter metadata ──────────────────────
    const numParams = parseInt(textKV['$PAR'] || '0', 10);
    const numEvents = parseInt(textKV['$TOT'] || '0', 10);
    const dataType  = (textKV['$DATATYPE'] || 'F').toUpperCase();
    const mode      = (textKV['$MODE'] || 'L').toUpperCase();
    const byteOrder = _parseByteOrder(textKV['$BYTEORD'] || '1,2,3,4');

    if (mode !== 'L') {
      throw new Error(`FCS: Only list mode ($MODE=L) supported, got "${mode}"`);
    }

    const parameters = [];
    for (let p = 1; p <= numParams; p++) {
      parameters.push({
        index:     p,
        name:      textKV[`$P${p}N`] || `P${p}`,
        stain:     textKV[`$P${p}S`] || '',
        bits:      parseInt(textKV[`$P${p}B`] || '32', 10),
        range:     parseFloat(textKV[`$P${p}R`] || '262144'),
        amp:       _parseAmplification(textKV[`$P${p}E`]),
        gain:      parseFloat(textKV[`$P${p}G`] || '1'),
        display:   textKV[`$P${p}D`] || 'Linear',
        filter:    textKV[`$P${p}F`] || '',
        voltage:   textKV[`$P${p}V`] || '',
      });
    }

    // ── 1f. Parse DATA segment (binary event matrix) ─────────
    const events = _parseDataSegment(
      buffer, actualDataStart, actualDataEnd,
      numEvents, numParams, parameters, dataType, byteOrder
    );

    // ── 1g. Parse compensation matrix ($SPILLOVER or $COMP) ──
    const compensationMatrix = _parseSpillover(textKV, parameters);

    _log(`Parsed ${events.length} events × ${numParams} params`);

    return {
      version,
      header: { textStart, textEnd, dataStart: actualDataStart, dataEnd: actualDataEnd, analStart, analEnd },
      text: textKV,
      parameters,
      events,
      numEvents: events.length,
      numParams,
      compensationMatrix,
    };
  }

  /**
   * Read ASCII string from byte array.
   */
  function _readASCII(bytes, start, end) {
    let s = '';
    for (let i = start; i < end && i < bytes.length; i++) {
      s += String.fromCharCode(bytes[i]);
    }
    return s;
  }

  /**
   * Read a byte offset from the HEADER segment (8-byte ASCII field).
   */
  function _readOffset(bytes, start, end) {
    const s = _readASCII(bytes, start, end).trim();
    return s ? parseInt(s, 10) || 0 : 0;
  }

  /**
   * Parse TEXT segment into key-value object.
   * Keys are uppercased for consistency.
   */
  function _parseTextSegment(raw, delimiter) {
    const kv = {};
    // Remove leading delimiter
    let text = raw;
    if (text.charAt(0) === delimiter) text = text.substring(1);
    // Remove trailing delimiter
    if (text.charAt(text.length - 1) === delimiter) text = text.substring(0, text.length - 1);

    const parts = text.split(delimiter);
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const key = parts[i].trim().toUpperCase();
      const val = parts[i + 1];
      if (key) kv[key] = val;
    }
    return kv;
  }

  /**
   * Parse $BYTEORD string → 'little' or 'big'.
   */
  function _parseByteOrder(s) {
    const trimmed = s.replace(/\s/g, '');
    if (trimmed === '1,2,3,4' || trimmed === '1,2') return 'little';
    return 'big';
  }

  /**
   * Parse $PnE amplification string "f1,f2".
   * Returns { decades: f1, offset: f2 } or null if linear.
   */
  function _parseAmplification(s) {
    if (!s) return null;
    const parts = s.split(',').map(x => parseFloat(x.trim()));
    if (parts.length < 2 || parts[0] === 0) return null;
    return { decades: parts[0], offset: parts[1] };
  }

  /**
   * Parse binary DATA segment into event matrix.
   * Each event is a Float64Array of parameter values.
   *
   * @returns {Float64Array[]} Array of events, each a Float64Array[numParams]
   */
  function _parseDataSegment(buffer, start, end, expectedEvents, numParams, params, dataType, byteOrder) {
    const littleEndian = (byteOrder === 'little');
    const view = new DataView(buffer, start, end - start + 1);
    const events = [];

    let offset = 0;
    const dataLength = end - start + 1;

    if (dataType === 'F') {
      // IEEE 754 float (32-bit)
      const bytesPerEvent = numParams * 4;
      const maxEvents = Math.min(expectedEvents, Math.floor(dataLength / bytesPerEvent));

      for (let e = 0; e < maxEvents; e++) {
        const event = new Float64Array(numParams);
        for (let p = 0; p < numParams; p++) {
          event[p] = view.getFloat32(offset, littleEndian);
          offset += 4;
        }
        events.push(event);
      }
    } else if (dataType === 'D') {
      // IEEE 754 double (64-bit)
      const bytesPerEvent = numParams * 8;
      const maxEvents = Math.min(expectedEvents, Math.floor(dataLength / bytesPerEvent));

      for (let e = 0; e < maxEvents; e++) {
        const event = new Float64Array(numParams);
        for (let p = 0; p < numParams; p++) {
          event[p] = view.getFloat64(offset, littleEndian);
          offset += 8;
        }
        events.push(event);
      }
    } else if (dataType === 'I') {
      // Unsigned integer ($PnB bits per parameter)
      for (let e = 0; e < expectedEvents; e++) {
        if (offset >= dataLength) break;
        const event = new Float64Array(numParams);
        for (let p = 0; p < numParams; p++) {
          const bits = params[p].bits;
          if (bits <= 8) {
            event[p] = view.getUint8(offset);
            offset += 1;
          } else if (bits <= 16) {
            event[p] = view.getUint16(offset, littleEndian);
            offset += 2;
          } else if (bits <= 32) {
            event[p] = view.getUint32(offset, littleEndian);
            offset += 4;
          } else {
            // 64-bit integer (rare): read as two 32-bit
            const lo = view.getUint32(offset, littleEndian);
            const hi = view.getUint32(offset + 4, littleEndian);
            event[p] = littleEndian ? (hi * 4294967296 + lo) : (lo * 4294967296 + hi);
            offset += 8;
          }
        }
        events.push(event);
      }
    } else if (dataType === 'A') {
      // ASCII mode (very rare) — skip, emit warning
      _log('Warning: $DATATYPE=A (ASCII) not commonly used; skipping DATA parse');
    }

    // Apply logarithmic amplification transforms
    for (let p = 0; p < numParams; p++) {
      const amp = params[p].amp;
      if (!amp) continue;
      const range = params[p].range;
      for (let e = 0; e < events.length; e++) {
        const x = events[e][p];
        events[e][p] = amp.offset * Math.pow(10, amp.decades * (x / range));
      }
    }

    return events;
  }

  /**
   * Parse $SPILLOVER / $COMP compensation matrix from TEXT segment.
   * Format: "N,name1,name2,...,nameN, v11,v12,...,vNN"
   *
   * @returns {Object|null} { channels, matrix } or null
   */
  function _parseSpillover(textKV, parameters) {
    const raw = textKV['$SPILLOVER'] || textKV['$COMP'] || textKV['SPILL'] || null;
    if (!raw) return null;

    const parts = raw.split(',').map(s => s.trim());
    const n = parseInt(parts[0], 10);
    if (isNaN(n) || n < 1 || parts.length < 1 + n + n * n) return null;

    const channels = parts.slice(1, 1 + n);
    const values = parts.slice(1 + n).map(Number);

    const matrix = [];
    for (let i = 0; i < n; i++) {
      matrix.push(values.slice(i * n, (i + 1) * n));
    }

    return { n, channels, matrix };
  }

  /**
   * Apply compensation to events: compensated = S^(-1) * measured
   * S is the spillover matrix. Only modifies fluorescence channels.
   *
   * @param {Object} fcsData — Parsed FCS data from parseFCS()
   * @returns {Float64Array[]} Compensated events
   */
  function applyCompensation(fcsData) {
    const comp = fcsData.compensationMatrix;
    if (!comp) return fcsData.events;

    const { n, channels, matrix } = comp;
    const params = fcsData.parameters;

    // Find parameter indices for compensation channels
    const indices = channels.map(ch => {
      const idx = params.findIndex(p => p.name === ch || p.stain === ch);
      return idx;
    }).filter(i => i >= 0);

    if (indices.length !== n) {
      _log('Warning: Could not match all spillover channels to parameters');
      return fcsData.events;
    }

    // Invert spillover matrix (Gauss-Jordan elimination)
    const inv = _invertMatrix(matrix, n);
    if (!inv) {
      _log('Warning: Spillover matrix is singular, cannot compensate');
      return fcsData.events;
    }

    // Apply inverse to each event
    const compensated = fcsData.events.map(event => {
      const out = new Float64Array(event);
      const raw = indices.map(i => event[i]);
      for (let i = 0; i < n; i++) {
        let val = 0;
        for (let j = 0; j < n; j++) {
          val += inv[i][j] * raw[j];
        }
        out[indices[i]] = val;
      }
      return out;
    });

    return compensated;
  }

  /**
   * Invert N×N matrix via Gauss-Jordan elimination.
   * @returns {number[][]|null} Inverted matrix or null if singular
   */
  function _invertMatrix(m, n) {
    // Create augmented matrix [M | I]
    const aug = [];
    for (let i = 0; i < n; i++) {
      aug[i] = new Float64Array(2 * n);
      for (let j = 0; j < n; j++) aug[i][j] = m[i][j];
      aug[i][n + i] = 1;
    }

    for (let col = 0; col < n; col++) {
      // Partial pivoting
      let maxRow = col;
      let maxVal = Math.abs(aug[col][col]);
      for (let row = col + 1; row < n; row++) {
        if (Math.abs(aug[row][col]) > maxVal) {
          maxVal = Math.abs(aug[row][col]);
          maxRow = row;
        }
      }
      if (maxVal < 1e-12) return null; // singular

      [aug[col], aug[maxRow]] = [aug[maxRow], aug[col]];

      const pivot = aug[col][col];
      for (let j = 0; j < 2 * n; j++) aug[col][j] /= pivot;

      for (let row = 0; row < n; row++) {
        if (row === col) continue;
        const factor = aug[row][col];
        for (let j = 0; j < 2 * n; j++) {
          aug[row][j] -= factor * aug[col][j];
        }
      }
    }

    const inv = [];
    for (let i = 0; i < n; i++) {
      inv[i] = Array.from(aug[i].slice(n, 2 * n));
    }
    return inv;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — PARAMETER EXTRACTION & TRANSFORM
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Common parameters in flow cytometry:
  //   FSC-A / FSC-H / FSC-W  — Forward scatter (area/height/width → cell size)
  //   SSC-A / SSC-H / SSC-W  — Side scatter (granularity/complexity)
  //   FITC-A / GFP           — Green fluorescence (488nm excitation, ~525nm emission)
  //   PE-A                   — Phycoerythrin (~575nm)
  //   APC-A                  — Allophycocyanin (~660nm)
  //   PerCP-A                — Peridinin chlorophyll (~680nm)
  //   Pacific Blue-A         — (~455nm)
  //   Time                   — Acquisition time
  //
  // Transforms:
  //   Linear:    y = x
  //   Log:       y = log10(x)  (for fluorescence, typically decades 4–5)
  //   Biexponential (logicle): Handles negative values from compensation
  //     Parks et al. (2006) Cytometry A 69:541–551
  // ═══════════════════════════════════════════════════════════════════════════

  /** Well-known parameter classification */
  const PARAM_TYPES = {
    'FSC-A': 'scatter', 'FSC-H': 'scatter', 'FSC-W': 'scatter',
    'SSC-A': 'scatter', 'SSC-H': 'scatter', 'SSC-W': 'scatter',
    'FITC-A': 'fluorescence', 'GFP': 'fluorescence',
    'PE-A': 'fluorescence', 'PE': 'fluorescence',
    'APC-A': 'fluorescence', 'APC': 'fluorescence',
    'PERCP-A': 'fluorescence', 'PERCP': 'fluorescence',
    'PACIFIC BLUE-A': 'fluorescence', 'DAPI': 'fluorescence',
    'PE-CY7-A': 'fluorescence', 'APC-CY7-A': 'fluorescence',
    'ALEXA FLUOR 488-A': 'fluorescence', 'ALEXA FLUOR 647-A': 'fluorescence',
    'BV421-A': 'fluorescence', 'BV510-A': 'fluorescence',
    'BV605-A': 'fluorescence', 'BV711-A': 'fluorescence',
    'BV786-A': 'fluorescence',
    'TIME': 'time',
  };

  /** Fluorochrome display colors for plotting */
  const FLUORO_COLORS = {
    'FITC-A': '#00cc44', 'GFP': '#00cc44', 'ALEXA FLUOR 488-A': '#00cc44',
    'PE-A': '#ff6600', 'PE': '#ff6600',
    'APC-A': '#cc0044', 'APC': '#cc0044', 'ALEXA FLUOR 647-A': '#cc0044',
    'PERCP-A': '#cc6600', 'PERCP': '#cc6600',
    'PACIFIC BLUE-A': '#4488ff', 'DAPI': '#4488ff', 'BV421-A': '#7744ff',
    'PE-CY7-A': '#ff4488', 'APC-CY7-A': '#ff0088',
    'BV510-A': '#44aaff', 'BV605-A': '#ff8800', 'BV711-A': '#ff44aa',
    'BV786-A': '#aa00ff',
  };

  /**
   * Get parameter values for a specific channel across all events or gated events.
   *
   * @param {Object} fcsData — Parsed FCS data
   * @param {string} paramName — Parameter name (e.g. 'FSC-A')
   * @param {number[]|null} eventIndices — Indices of events to include (null = all)
   * @returns {Float64Array}
   */
  function getParameterValues(fcsData, paramName, eventIndices) {
    const pIdx = fcsData.parameters.findIndex(p =>
      p.name.toUpperCase() === paramName.toUpperCase() ||
      p.stain.toUpperCase() === paramName.toUpperCase()
    );
    if (pIdx < 0) throw new Error(`Parameter "${paramName}" not found`);

    const indices = eventIndices || Array.from({ length: fcsData.events.length }, (_, i) => i);
    const values = new Float64Array(indices.length);
    for (let i = 0; i < indices.length; i++) {
      values[i] = fcsData.events[indices[i]][pIdx];
    }
    return values;
  }

  /**
   * Classify parameter type.
   */
  function classifyParam(name) {
    return PARAM_TYPES[name.toUpperCase()] || 'unknown';
  }

  /**
   * Log10 transform (with floor for negatives from compensation).
   */
  function logTransform(values, floor) {
    const f = floor || 1;
    const out = new Float64Array(values.length);
    for (let i = 0; i < values.length; i++) {
      out[i] = Math.log10(Math.max(values[i], f));
    }
    return out;
  }

  /**
   * Biexponential (logicle) approximation for compensated data.
   * Simplified Logicle: handles negative values gracefully.
   * Parks et al. (2006) Cytometry A 69:541–551
   *
   * @param {Float64Array} values
   * @param {number} T — Top of scale (e.g. 262144)
   * @param {number} W — Width of linear region (decades, ~0.5–2)
   * @param {number} M — Total decades of display (typically 4.5)
   * @param {number} A — Additional decades of negative display (~0)
   * @returns {Float64Array}
   */
  function biexponentialTransform(values, T, W, M, A) {
    T = T || 262144;
    W = W || 0.5;
    M = M || 4.5;
    A = A || 0;

    const out = new Float64Array(values.length);
    const p = M + A;
    const w = W / (M + A);
    const x2 = A / (M + A);
    const x1 = x2 + w;
    const x0 = x2 + 2 * w;
    const b = (M + A) * Math.LN10;
    const d = _solveBiexpD(b, w, p);
    const ca = T / (Math.exp(b) + d * b - 1);

    for (let i = 0; i < values.length; i++) {
      const x = values[i];
      // Approximate inverse: map each value to [0,1] display scale
      // Using Newton's method on the logicle function
      const y = _biexpRoot(x, ca, b, d, T);
      out[i] = y;
    }
    return out;
  }

  function _solveBiexpD(b, w, p) {
    // Approximate d parameter for biexponential using fixed-point iteration
    let d = 1;
    for (let iter = 0; iter < 50; iter++) {
      const eb = Math.exp(b);
      const f = 2 * d * (Math.log(d) - Math.log(b)) + 2 * (b + d) * w - b;
      const fp = 2 * (Math.log(d) - Math.log(b)) + 2 * w + 2 / d * (b + d) * w;
      if (Math.abs(fp) < 1e-15) break;
      d = d - f / fp;
      if (d < 0.001) d = 0.001;
    }
    return d;
  }

  function _biexpRoot(x, ca, b, d, T) {
    // Simplified: bijective mapping of x to [0,1] for display
    // For positive values: use log-like mapping
    // For near-zero / negative: linear mapping through zero
    if (T <= 0) return 0;
    const sign = x >= 0 ? 1 : -1;
    const ax = Math.abs(x);
    if (ax < 1) return sign * ax / T;
    const logVal = Math.log10(ax) / Math.log10(T);
    return sign * Math.min(logVal, 1);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — SCATTER PLOT RENDERER (Canvas 2D with density coloring)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Renders FSC-A vs SSC-A (or any two parameters) on a Canvas2D element.
  // Features:
  //   - Density coloring (kernel grid with colormap: blue → cyan → green → yellow → red)
  //   - Log/linear axes per parameter type
  //   - Axis labels with tick marks
  //   - Smooth rendering with requestAnimationFrame
  //   - Zoom/pan support (scroll + drag)
  //   - Overlay: gate polygons + selected events highlighting
  //   - Down-sampling for >100k events (reservoir sampling)
  // ═══════════════════════════════════════════════════════════════════════════

  const SCATTER_CONFIG = {
    margin: { top: 30, right: 20, bottom: 50, left: 60 },
    dotSize: 1.5,
    maxRenderEvents: 80000,     // downsample above this
    densityBins: 128,           // grid resolution for density
    colorStops: [
      [0.00, '#0d1117'],
      [0.05, '#0044cc'],
      [0.15, '#0088ff'],
      [0.30, '#00ccaa'],
      [0.50, '#44dd44'],
      [0.70, '#cccc00'],
      [0.85, '#ff8800'],
      [1.00, '#ff2200'],
    ],
  };

  /**
   * Render a 2D scatter plot (dot plot) on a Canvas element.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {Object} fcsData — Parsed FCS data
   * @param {string} xParam — X-axis parameter name
   * @param {string} yParam — Y-axis parameter name
   * @param {Object} opts — { xLog, yLog, gatePolygons, highlightIndices, eventIndices }
   * @returns {Object} plotState — { xScale, yScale, ... } for interaction
   */
  function renderScatter(canvas, fcsData, xParam, yParam, opts = {}) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const m = SCATTER_CONFIG.margin;
    const plotW = W - m.left - m.right;
    const plotH = H - m.top - m.bottom;

    const pxIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === xParam.toUpperCase());
    const pyIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === yParam.toUpperCase());
    if (pxIdx < 0 || pyIdx < 0) {
      _log(`Scatter: Parameter not found (x=${xParam}, y=${yParam})`);
      return null;
    }

    // Get event indices (all or gated subset)
    let indices = opts.eventIndices || null;
    const events = fcsData.events;
    const total = indices ? indices.length : events.length;

    // Downsample if necessary (reservoir sampling)
    let sampleIndices;
    if (total > SCATTER_CONFIG.maxRenderEvents) {
      sampleIndices = _reservoirSample(total, SCATTER_CONFIG.maxRenderEvents, indices);
    } else {
      sampleIndices = indices || Array.from({ length: events.length }, (_, i) => i);
    }

    // Extract x, y arrays
    const xArr = new Float64Array(sampleIndices.length);
    const yArr = new Float64Array(sampleIndices.length);
    for (let i = 0; i < sampleIndices.length; i++) {
      xArr[i] = events[sampleIndices[i]][pxIdx];
      yArr[i] = events[sampleIndices[i]][pyIdx];
    }

    // Compute ranges
    const xLog = opts.xLog || false;
    const yLog = opts.yLog || false;
    const xRange = _computeRange(xArr, xLog);
    const yRange = _computeRange(yArr, yLog);

    // Transform functions
    const xTfm = xLog ? (v => Math.log10(Math.max(v, xRange.floor))) : (v => v);
    const yTfm = yLog ? (v => Math.log10(Math.max(v, yRange.floor))) : (v => v);

    const xScale = v => m.left + ((xTfm(v) - xRange.min) / (xRange.max - xRange.min)) * plotW;
    const yScale = v => m.top + plotH - ((yTfm(v) - yRange.min) / (yRange.max - yRange.min)) * plotH;

    // ── Clear canvas ──
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    // ── Compute density grid ──
    const bins = SCATTER_CONFIG.densityBins;
    const density = new Float32Array(bins * bins);
    let maxDensity = 0;

    for (let i = 0; i < xArr.length; i++) {
      const bx = Math.floor(((xTfm(xArr[i]) - xRange.min) / (xRange.max - xRange.min)) * (bins - 1));
      const by = Math.floor(((yTfm(yArr[i]) - yRange.min) / (yRange.max - yRange.min)) * (bins - 1));
      if (bx >= 0 && bx < bins && by >= 0 && by < bins) {
        density[by * bins + bx]++;
      }
    }

    // Gaussian blur (3x3 kernel) for smooth density
    const blurred = _blurDensity(density, bins, bins);
    for (let i = 0; i < blurred.length; i++) {
      if (blurred[i] > maxDensity) maxDensity = blurred[i];
    }

    // ── Build colormap ──
    const colormap = _buildColormap(256);

    // ── Render dots with density coloring ──
    for (let i = 0; i < xArr.length; i++) {
      const bx = Math.floor(((xTfm(xArr[i]) - xRange.min) / (xRange.max - xRange.min)) * (bins - 1));
      const by = Math.floor(((yTfm(yArr[i]) - yRange.min) / (yRange.max - yRange.min)) * (bins - 1));
      let d = 0;
      if (bx >= 0 && bx < bins && by >= 0 && by < bins) {
        d = maxDensity > 0 ? blurred[by * bins + bx] / maxDensity : 0;
      }
      const ci = Math.min(Math.floor(d * 255), 255);
      const color = colormap[ci];

      const px = xScale(xArr[i]);
      const py = yScale(yArr[i]);

      ctx.fillStyle = color;
      ctx.fillRect(px - 0.75, py - 0.75, SCATTER_CONFIG.dotSize, SCATTER_CONFIG.dotSize);
    }

    // ── Highlight gated events ──
    if (opts.highlightIndices && opts.highlightIndices.length > 0) {
      ctx.fillStyle = 'rgba(0, 255, 128, 0.65)';
      for (const idx of opts.highlightIndices) {
        const px = xScale(events[idx][pxIdx]);
        const py = yScale(events[idx][pyIdx]);
        ctx.fillRect(px - 1, py - 1, 2.5, 2.5);
      }
    }

    // ── Draw gate polygons ──
    if (opts.gatePolygons) {
      for (const gate of opts.gatePolygons) {
        _drawGatePolygon(ctx, gate, xScale, yScale, pxIdx, pyIdx, fcsData.parameters);
      }
    }

    // ── Axes ──
    _drawAxes(ctx, W, H, m, plotW, plotH, xParam, yParam, xRange, yRange, xLog, yLog);

    return {
      xScale, yScale, xRange, yRange,
      xLog, yLog, xParam, yParam,
      pxIdx, pyIdx,
      margin: m, plotW, plotH,
    };
  }

  /**
   * Reservoir sampling for downsampling large datasets.
   */
  function _reservoirSample(total, k, sourceIndices) {
    const result = new Array(k);
    for (let i = 0; i < k; i++) {
      result[i] = sourceIndices ? sourceIndices[i] : i;
    }
    for (let i = k; i < total; i++) {
      const j = Math.floor(Math.random() * (i + 1));
      if (j < k) {
        result[j] = sourceIndices ? sourceIndices[i] : i;
      }
    }
    return result;
  }

  /**
   * Compute display range for an array of values.
   */
  function _computeRange(arr, isLog) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < arr.length; i++) {
      if (arr[i] < min) min = arr[i];
      if (arr[i] > max) max = arr[i];
    }
    if (isLog) {
      const floor = 1;
      return {
        min: Math.log10(Math.max(min, floor)),
        max: Math.log10(Math.max(max, floor + 1)),
        floor,
      };
    }
    const pad = (max - min) * 0.02 || 1;
    return { min: min - pad, max: max + pad, floor: 0 };
  }

  /**
   * 3x3 Gaussian blur on a density grid.
   */
  function _blurDensity(grid, w, h) {
    const out = new Float32Array(w * h);
    const kernel = [
      0.0625, 0.125, 0.0625,
      0.125,  0.25,  0.125,
      0.0625, 0.125, 0.0625,
    ];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        let sum = 0;
        let ki = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            sum += grid[(y + dy) * w + (x + dx)] * kernel[ki++];
          }
        }
        out[y * w + x] = sum;
      }
    }
    return out;
  }

  /**
   * Build a 256-color density colormap (blue → cyan → green → yellow → red).
   */
  function _buildColormap(n) {
    const stops = SCATTER_CONFIG.colorStops;
    const map = new Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      // Find surrounding stops
      let lo = 0, hi = stops.length - 1;
      for (let s = 0; s < stops.length - 1; s++) {
        if (t >= stops[s][0] && t <= stops[s + 1][0]) {
          lo = s; hi = s + 1; break;
        }
      }
      const range = stops[hi][0] - stops[lo][0] || 1;
      const frac = (t - stops[lo][0]) / range;
      map[i] = _lerpColor(stops[lo][1], stops[hi][1], frac);
    }
    return map;
  }

  function _lerpColor(c1, c2, t) {
    const r1 = parseInt(c1.slice(1, 3), 16), g1 = parseInt(c1.slice(3, 5), 16), b1 = parseInt(c1.slice(5, 7), 16);
    const r2 = parseInt(c2.slice(1, 3), 16), g2 = parseInt(c2.slice(3, 5), 16), b2 = parseInt(c2.slice(5, 7), 16);
    const r = Math.round(r1 + (r2 - r1) * t);
    const g = Math.round(g1 + (g2 - g1) * t);
    const b = Math.round(b1 + (b2 - b1) * t);
    return `rgb(${r},${g},${b})`;
  }

  /**
   * Draw a gate polygon overlay.
   */
  function _drawGatePolygon(ctx, gate, xScale, yScale, pxIdx, pyIdx, params) {
    if (!gate.vertices || gate.vertices.length < 3) return;

    const color = gate.color || '#00ff88';
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.globalAlpha = 0.9;

    ctx.beginPath();
    const v0 = gate.vertices[0];
    ctx.moveTo(xScale(v0[0]), yScale(v0[1]));
    for (let i = 1; i < gate.vertices.length; i++) {
      const v = gate.vertices[i];
      ctx.lineTo(xScale(v[0]), yScale(v[1]));
    }
    ctx.closePath();
    ctx.stroke();

    // Fill with transparent color
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = color;
    ctx.fill();

    // Gate label
    ctx.globalAlpha = 1;
    ctx.font = '11px Inter, monospace';
    ctx.fillStyle = color;
    const cx = gate.vertices.reduce((s, v) => s + xScale(v[0]), 0) / gate.vertices.length;
    const cy = gate.vertices.reduce((s, v) => s + yScale(v[1]), 0) / gate.vertices.length;
    ctx.fillText(gate.name || 'Gate', cx - 15, cy - 5);

    ctx.restore();
  }

  /**
   * Draw axes, ticks, and labels.
   */
  function _drawAxes(ctx, W, H, m, plotW, plotH, xLabel, yLabel, xRange, yRange, xLog, yLog) {
    ctx.save();
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#8b949e';
    ctx.font = '11px Inter, monospace';

    // Plot border
    ctx.strokeRect(m.left, m.top, plotW, plotH);

    // X-axis ticks
    const xTicks = _generateTicks(xRange.min, xRange.max, 6, xLog);
    for (const v of xTicks) {
      const x = m.left + ((v - xRange.min) / (xRange.max - xRange.min)) * plotW;
      ctx.beginPath(); ctx.moveTo(x, m.top + plotH); ctx.lineTo(x, m.top + plotH + 5); ctx.stroke();
      const label = xLog ? `10^${v.toFixed(1)}` : _formatTick(v);
      ctx.fillText(label, x - ctx.measureText(label).width / 2, m.top + plotH + 18);
      // Grid line
      ctx.save(); ctx.strokeStyle = '#21262d'; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.moveTo(x, m.top); ctx.lineTo(x, m.top + plotH); ctx.stroke();
      ctx.restore();
    }

    // Y-axis ticks
    const yTicks = _generateTicks(yRange.min, yRange.max, 6, yLog);
    for (const v of yTicks) {
      const y = m.top + plotH - ((v - yRange.min) / (yRange.max - yRange.min)) * plotH;
      ctx.beginPath(); ctx.moveTo(m.left - 5, y); ctx.lineTo(m.left, y); ctx.stroke();
      const label = yLog ? `10^${v.toFixed(1)}` : _formatTick(v);
      ctx.fillText(label, m.left - ctx.measureText(label).width - 8, y + 4);
      ctx.save(); ctx.strokeStyle = '#21262d'; ctx.globalAlpha = 0.5;
      ctx.beginPath(); ctx.moveTo(m.left, y); ctx.lineTo(m.left + plotW, y); ctx.stroke();
      ctx.restore();
    }

    // Axis labels
    ctx.fillStyle = '#c9d1d9';
    ctx.font = 'bold 12px Inter, monospace';
    ctx.fillText(xLabel, m.left + plotW / 2 - ctx.measureText(xLabel).width / 2, H - 8);

    ctx.save();
    ctx.translate(14, m.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, -ctx.measureText(yLabel).width / 2, 0);
    ctx.restore();

    ctx.restore();
  }

  function _generateTicks(min, max, count, isLog) {
    const ticks = [];
    const step = (max - min) / count;
    for (let i = 0; i <= count; i++) {
      ticks.push(min + step * i);
    }
    return ticks;
  }

  function _formatTick(v) {
    if (Math.abs(v) >= 1000000) return (v / 1000000).toFixed(1) + 'M';
    if (Math.abs(v) >= 1000) return (v / 1000).toFixed(1) + 'K';
    return v.toFixed(0);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — LASSO GATING (freehand polygon, winding-number point-in-polygon)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Gating is the core operation in flow cytometry analysis.
  // Users draw a freehand polygon on the scatter plot to select a population.
  //
  // Implementation:
  //   1. Mouse/touch down → start collecting points
  //   2. Mouse/touch move → add point, draw polyline in real-time
  //   3. Mouse/touch up → close polygon, apply point-in-polygon test
  //
  // Point-in-polygon: Winding number algorithm (Hormann & Agathos, 2001)
  //   - Handles complex (self-intersecting) polygons
  //   - O(n) per point, O(n*m) total (m=events, n=polygon vertices)
  //   - More robust than ray-casting for edge cases
  //
  // For performance with >500k events, we use a bounding-box pre-filter
  // and typed arrays.
  // ═══════════════════════════════════════════════════════════════════════════

  /** Active gates storage */
  let _gates = [];
  let _nextGateId = 1;

  /** Lasso drawing state */
  let _lassoState = {
    active: false,
    points: [],      // canvas coordinates [{x, y}]
    dataPoints: [],   // data-space coordinates [[x, y]]
  };

  /**
   * Bind lasso gating to a canvas element.
   * Activates on mouse/touch interaction when gating mode is enabled.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {Object} plotState — from renderScatter()
   * @param {Object} fcsData — Parsed FCS data
   * @param {Function} onGateCreated — callback(gate)
   */
  function bindLasso(canvas, plotState, fcsData, onGateCreated) {
    if (!plotState || !fcsData) return;

    const m = plotState.margin;

    function canvasToData(cx, cy) {
      const xFrac = (cx - m.left) / plotState.plotW;
      const yFrac = 1 - (cy - m.top) / plotState.plotH;
      const xRange = plotState.xRange;
      const yRange = plotState.yRange;
      const xVal = xRange.min + xFrac * (xRange.max - xRange.min);
      const yVal = yRange.min + yFrac * (yRange.max - yRange.min);

      // Inverse log transform if needed
      const x = plotState.xLog ? Math.pow(10, xVal) : xVal;
      const y = plotState.yLog ? Math.pow(10, yVal) : yVal;
      return [x, y];
    }

    function onPointerDown(e) {
      if (!_gatingModeActive) return;
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const cy = (e.clientY - rect.top) * (canvas.height / rect.height);

      if (cx < m.left || cx > m.left + plotState.plotW ||
          cy < m.top || cy > m.top + plotState.plotH) return;

      _lassoState.active = true;
      _lassoState.points = [{ x: cx, y: cy }];
      _lassoState.dataPoints = [canvasToData(cx, cy)];

      canvas.style.cursor = 'crosshair';
      e.preventDefault();
    }

    function onPointerMove(e) {
      if (!_lassoState.active) return;
      const rect = canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (canvas.width / rect.width);
      const cy = (e.clientY - rect.top) * (canvas.height / rect.height);

      _lassoState.points.push({ x: cx, y: cy });
      _lassoState.dataPoints.push(canvasToData(cx, cy));

      // Draw the lasso polyline in real-time
      _drawLassoOverlay(canvas, _lassoState.points);
      e.preventDefault();
    }

    function onPointerUp(e) {
      if (!_lassoState.active) return;
      _lassoState.active = false;
      canvas.style.cursor = 'default';

      // Need at least 3 points for a polygon
      if (_lassoState.dataPoints.length < 3) {
        _lassoState.points = [];
        _lassoState.dataPoints = [];
        return;
      }

      // Simplify polygon (Douglas-Peucker) to reduce vertex count
      const simplified = _simplifyPolygon(_lassoState.dataPoints, 0.5);
      if (simplified.length < 3) return;

      // Create gate
      const gate = _createGate(
        simplified,
        plotState.xParam,
        plotState.yParam,
        fcsData
      );

      _gates.push(gate);

      if (onGateCreated) onGateCreated(gate);

      // Reset lasso
      _lassoState.points = [];
      _lassoState.dataPoints = [];
    }

    // Remove any previous listeners (avoid duplicates)
    canvas._fcsLasso?.cleanup?.();

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);

    canvas._fcsLasso = {
      cleanup: () => {
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
      }
    };
  }

  let _gatingModeActive = false;

  /**
   * Enable/disable gating mode (lasso drawing).
   */
  function setGatingMode(active) {
    _gatingModeActive = active;
    const canvas = _panel?.querySelector('#fcs-scatter-canvas');
    if (canvas) canvas.style.cursor = active ? 'crosshair' : 'default';
  }

  /**
   * Draw lasso polyline overlay (temporary, during drawing).
   */
  function _drawLassoOverlay(canvas, points) {
    if (points.length < 2) return;

    // Get existing plot image and redraw lasso on top
    const ctx = canvas.getContext('2d');

    // Save & restore: we use an auxiliary overlay approach
    // Store last full render and redraw with lasso
    if (!canvas._fcsBackBuffer) {
      canvas._fcsBackBuffer = document.createElement('canvas');
      canvas._fcsBackBuffer.width = canvas.width;
      canvas._fcsBackBuffer.height = canvas.height;
    }

    // On first lasso point, snapshot the current canvas
    if (points.length === 2) {
      canvas._fcsBackBuffer.width = canvas.width;
      canvas._fcsBackBuffer.height = canvas.height;
      canvas._fcsBackBuffer.getContext('2d').drawImage(canvas, 0, 0);
    }

    // Restore base image
    ctx.drawImage(canvas._fcsBackBuffer, 0, 0);

    // Draw lasso
    ctx.save();
    ctx.strokeStyle = '#00ff88';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.shadowColor = '#00ff88';
    ctx.shadowBlur = 4;

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    // Close to start point
    ctx.lineTo(points[0].x, points[0].y);
    ctx.stroke();

    // Fill with semi-transparent green
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#00ff88';
    ctx.fill();

    ctx.restore();
  }

  /**
   * Create a gate from polygon vertices.
   * Immediately computes which events are inside.
   *
   * @param {number[][]} vertices — [[x,y], ...] in data space
   * @param {string} xParam — X parameter name
   * @param {string} yParam — Y parameter name
   * @param {Object} fcsData — Parsed FCS data
   * @returns {Object} Gate object
   */
  function _createGate(vertices, xParam, yParam, fcsData) {
    const id = _nextGateId++;
    const name = _generateGateName(xParam, yParam, id);
    const color = _gateColors[id % _gateColors.length];

    const pxIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === xParam.toUpperCase());
    const pyIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === yParam.toUpperCase());

    // Point-in-polygon test for all events
    const eventIndices = _applyGateToEvents(vertices, fcsData.events, pxIdx, pyIdx);

    const gate = {
      id,
      name,
      color,
      vertices,
      xParam,
      yParam,
      pxIdx,
      pyIdx,
      eventIndices,
      eventCount: eventIndices.length,
      totalEvents: fcsData.events.length,
      percentage: (eventIndices.length / Math.max(fcsData.events.length, 1)) * 100,
      parentGateId: null,
      stats: null, // computed on demand
    };

    _log(`Gate "${name}": ${eventIndices.length}/${fcsData.events.length} events (${gate.percentage.toFixed(2)}%)`);

    return gate;
  }

  const _gateColors = [
    '#00ff88', '#ff6644', '#44aaff', '#ffaa00', '#cc44ff',
    '#00cccc', '#ff4488', '#88ff44', '#ff88cc', '#44ffcc',
  ];

  function _generateGateName(xParam, yParam, id) {
    // Clean parameter names
    const x = xParam.replace(/-[AHW]$/i, '');
    const y = yParam.replace(/-[AHW]$/i, '');
    return `${x}/${y} Gate ${id}`;
  }

  /**
   * Apply point-in-polygon test to all events.
   * Uses bounding-box pre-filter + winding number algorithm.
   *
   * @param {number[][]} polygon — vertices [[x,y],...]
   * @param {Float64Array[]} events — all events
   * @param {number} pxIdx — X parameter index
   * @param {number} pyIdx — Y parameter index
   * @returns {number[]} Array of event indices inside the polygon
   */
  function _applyGateToEvents(polygon, events, pxIdx, pyIdx) {
    // Bounding box pre-filter
    let bbMinX = Infinity, bbMaxX = -Infinity;
    let bbMinY = Infinity, bbMaxY = -Infinity;
    for (const [vx, vy] of polygon) {
      if (vx < bbMinX) bbMinX = vx;
      if (vx > bbMaxX) bbMaxX = vx;
      if (vy < bbMinY) bbMinY = vy;
      if (vy > bbMaxY) bbMaxY = vy;
    }

    const inside = [];
    for (let i = 0; i < events.length; i++) {
      const x = events[i][pxIdx];
      const y = events[i][pyIdx];

      // Quick bounding box check
      if (x < bbMinX || x > bbMaxX || y < bbMinY || y > bbMaxY) continue;

      // Winding number test
      if (_windingNumber(x, y, polygon) !== 0) {
        inside.push(i);
      }
    }
    return inside;
  }

  /**
   * Winding number algorithm for point-in-polygon.
   * Hormann & Agathos (2001) — handles complex polygons.
   *
   * @param {number} px — Point x
   * @param {number} py — Point y
   * @param {number[][]} polygon — [[x,y],...]
   * @returns {number} Winding number (0 = outside, non-zero = inside)
   */
  function _windingNumber(px, py, polygon) {
    let wn = 0;
    const n = polygon.length;

    for (let i = 0; i < n; i++) {
      const x1 = polygon[i][0], y1 = polygon[i][1];
      const x2 = polygon[(i + 1) % n][0], y2 = polygon[(i + 1) % n][1];

      if (y1 <= py) {
        if (y2 > py) {
          // Upward crossing
          if (_isLeft(x1, y1, x2, y2, px, py) > 0) wn++;
        }
      } else {
        if (y2 <= py) {
          // Downward crossing
          if (_isLeft(x1, y1, x2, y2, px, py) < 0) wn--;
        }
      }
    }
    return wn;
  }

  /**
   * Is point (px,py) to the left of line (x1,y1)→(x2,y2)?
   * Returns >0 if left, <0 if right, 0 if on the line.
   */
  function _isLeft(x1, y1, x2, y2, px, py) {
    return (x2 - x1) * (py - y1) - (px - x1) * (y2 - y1);
  }

  /**
   * Douglas-Peucker polygon simplification.
   * Reduces vertex count while preserving shape.
   */
  function _simplifyPolygon(points, epsilon) {
    if (points.length <= 3) return points;

    let maxDist = 0;
    let maxIdx = 0;
    const start = points[0];
    const end = points[points.length - 1];

    for (let i = 1; i < points.length - 1; i++) {
      const d = _pointLineDistance(points[i], start, end);
      if (d > maxDist) { maxDist = d; maxIdx = i; }
    }

    if (maxDist > epsilon) {
      const left = _simplifyPolygon(points.slice(0, maxIdx + 1), epsilon);
      const right = _simplifyPolygon(points.slice(maxIdx), epsilon);
      return left.slice(0, -1).concat(right);
    }
    return [start, end];
  }

  function _pointLineDistance(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
    const proj = [a[0] + t * dx, a[1] + t * dy];
    return Math.hypot(p[0] - proj[0], p[1] - proj[1]);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — HISTOGRAM RENDERER (fluorescence distribution)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Renders a histogram of a single parameter (typically fluorescence).
  // Features:
  //   - Configurable bin count (50–1000)
  //   - Linear or log X-axis
  //   - Overlay multiple gates with different colors
  //   - Smooth kernel density estimate (KDE) option
  //   - Threshold marker for positive/negative gating
  //   - Area under curve fill
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Render a histogram on a Canvas element.
   *
   * @param {HTMLCanvasElement} canvas
   * @param {Object} fcsData — Parsed FCS data
   * @param {string} paramName — Parameter to histogram
   * @param {Object} opts — { bins, logX, eventIndices, overlays, threshold, kde }
   * @returns {Object} histState
   */
  function renderHistogram(canvas, fcsData, paramName, opts = {}) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const m = { top: 30, right: 20, bottom: 50, left: 60 };
    const plotW = W - m.left - m.right;
    const plotH = H - m.top - m.bottom;

    const numBins = opts.bins || 256;
    const logX = opts.logX !== undefined ? opts.logX : true;
    const threshold = opts.threshold !== undefined ? opts.threshold : null;
    const showKDE = opts.kde || false;

    const pIdx = fcsData.parameters.findIndex(p =>
      p.name.toUpperCase() === paramName.toUpperCase() ||
      p.stain.toUpperCase() === paramName.toUpperCase()
    );
    if (pIdx < 0) {
      _log(`Histogram: Parameter "${paramName}" not found`);
      return null;
    }

    // Event data
    const indices = opts.eventIndices || Array.from({ length: fcsData.events.length }, (_, i) => i);
    const values = new Float64Array(indices.length);
    for (let i = 0; i < indices.length; i++) {
      values[i] = fcsData.events[indices[i]][pIdx];
    }

    // Transform to log if requested
    const floor = 1;
    const tfmValues = logX ? values.map(v => Math.log10(Math.max(v, floor))) : values;

    // Compute range
    let vMin = Infinity, vMax = -Infinity;
    for (let i = 0; i < tfmValues.length; i++) {
      if (tfmValues[i] < vMin) vMin = tfmValues[i];
      if (tfmValues[i] > vMax) vMax = tfmValues[i];
    }
    const pad = (vMax - vMin) * 0.01 || 0.1;
    vMin -= pad; vMax += pad;

    // Bin the data
    const binWidth = (vMax - vMin) / numBins;
    const bins = new Float64Array(numBins);
    for (let i = 0; i < tfmValues.length; i++) {
      const bi = Math.min(Math.floor((tfmValues[i] - vMin) / binWidth), numBins - 1);
      if (bi >= 0) bins[bi]++;
    }

    let maxBin = 0;
    for (let i = 0; i < numBins; i++) {
      if (bins[i] > maxBin) maxBin = bins[i];
    }

    // ── Clear canvas ──
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    // Color for this parameter
    const color = FLUORO_COLORS[paramName.toUpperCase()] || '#44aaff';

    // ── Draw histogram bars ──
    const barW = plotW / numBins;
    for (let i = 0; i < numBins; i++) {
      const barH = maxBin > 0 ? (bins[i] / maxBin) * plotH : 0;
      const x = m.left + i * barW;
      const y = m.top + plotH - barH;

      // Fill
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x, y, Math.max(barW - 0.5, 0.5), barH);

      // Outline
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, Math.max(barW - 0.5, 0.5), 1);
    }
    ctx.globalAlpha = 1;

    // ── KDE overlay (Gaussian kernel) ──
    if (showKDE && tfmValues.length > 10) {
      const kde = _computeKDE(tfmValues, vMin, vMax, numBins);
      let kdeMax = 0;
      for (let i = 0; i < kde.length; i++) if (kde[i] > kdeMax) kdeMax = kde[i];

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      for (let i = 0; i < numBins; i++) {
        const x = m.left + (i + 0.5) * barW;
        const y = m.top + plotH - (kdeMax > 0 ? (kde[i] / kdeMax) * plotH : 0);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // ── Gate overlays ──
    if (opts.overlays && opts.overlays.length > 0) {
      for (const overlay of opts.overlays) {
        _renderHistogramOverlay(ctx, fcsData, pIdx, overlay, vMin, vMax, numBins, maxBin, m, plotW, plotH, barW, logX, floor);
      }
    }

    // ── Threshold line ──
    let thresholdPixel = null;
    if (threshold !== null) {
      const tfmThreshold = logX ? Math.log10(Math.max(threshold, floor)) : threshold;
      const tx = m.left + ((tfmThreshold - vMin) / (vMax - vMin)) * plotW;
      thresholdPixel = tx;

      ctx.save();
      ctx.strokeStyle = '#ff4444';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(tx, m.top);
      ctx.lineTo(tx, m.top + plotH);
      ctx.stroke();

      // Threshold label
      ctx.setLineDash([]);
      ctx.fillStyle = '#ff4444';
      ctx.font = 'bold 11px Inter, monospace';
      const label = logX ? `10^${tfmThreshold.toFixed(2)}` : threshold.toFixed(0);
      ctx.fillText(`Threshold: ${label}`, tx + 5, m.top + 15);

      // Calculate positive percentage
      let positiveCount = 0;
      for (let i = 0; i < values.length; i++) {
        if (values[i] >= threshold) positiveCount++;
      }
      const pct = (positiveCount / Math.max(values.length, 1)) * 100;
      ctx.fillText(`${pct.toFixed(1)}% +`, tx + 5, m.top + 30);

      ctx.restore();
    }

    // ── Axes ──
    ctx.save();
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 1;
    ctx.strokeRect(m.left, m.top, plotW, plotH);

    ctx.fillStyle = '#8b949e';
    ctx.font = '11px Inter, monospace';

    // X-axis
    const xTicks = _generateTicks(vMin, vMax, 8, false);
    for (const v of xTicks) {
      const x = m.left + ((v - vMin) / (vMax - vMin)) * plotW;
      ctx.beginPath(); ctx.moveTo(x, m.top + plotH); ctx.lineTo(x, m.top + plotH + 5); ctx.stroke();
      const label = logX ? `10^${v.toFixed(1)}` : _formatTick(v);
      ctx.fillText(label, x - ctx.measureText(label).width / 2, m.top + plotH + 18);
    }

    // Y-axis
    const yTicks = _generateTicks(0, maxBin, 5, false);
    for (const v of yTicks) {
      const y = m.top + plotH - (maxBin > 0 ? (v / maxBin) * plotH : 0);
      ctx.beginPath(); ctx.moveTo(m.left - 5, y); ctx.lineTo(m.left, y); ctx.stroke();
      ctx.fillText(_formatTick(v), m.left - ctx.measureText(_formatTick(v)).width - 8, y + 4);
    }

    // Labels
    ctx.fillStyle = '#c9d1d9';
    ctx.font = 'bold 12px Inter, monospace';
    ctx.fillText(paramName, m.left + plotW / 2 - ctx.measureText(paramName).width / 2, H - 8);
    ctx.save();
    ctx.translate(14, m.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText('Count', -ctx.measureText('Count').width / 2, 0);
    ctx.restore();

    ctx.restore();

    return {
      paramName, pIdx, bins, numBins, vMin, vMax, binWidth,
      logX, threshold, thresholdPixel, totalEvents: indices.length,
      margin: m, plotW, plotH,
    };
  }

  /**
   * Render a gate overlay on the histogram.
   */
  function _renderHistogramOverlay(ctx, fcsData, pIdx, overlay, vMin, vMax, numBins, maxBinAll, m, plotW, plotH, barW, logX, floor) {
    const oIndices = overlay.eventIndices || [];
    const oColor = overlay.color || '#ff6644';
    const oBins = new Float64Array(numBins);
    const binWidth = (vMax - vMin) / numBins;

    for (const idx of oIndices) {
      let v = fcsData.events[idx][pIdx];
      if (logX) v = Math.log10(Math.max(v, floor));
      const bi = Math.min(Math.floor((v - vMin) / binWidth), numBins - 1);
      if (bi >= 0) oBins[bi]++;
    }

    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = oColor;
    for (let i = 0; i < numBins; i++) {
      const barH = maxBinAll > 0 ? (oBins[i] / maxBinAll) * plotH : 0;
      ctx.fillRect(m.left + i * barW, m.top + plotH - barH, Math.max(barW - 0.5, 0.5), barH);
    }
    ctx.restore();
  }

  /**
   * Gaussian Kernel Density Estimation.
   * Bandwidth: Silverman's rule of thumb.
   */
  function _computeKDE(values, xMin, xMax, numPoints) {
    const n = values.length;
    // Silverman bandwidth
    let mean = 0, variance = 0;
    for (let i = 0; i < n; i++) mean += values[i];
    mean /= n;
    for (let i = 0; i < n; i++) variance += (values[i] - mean) ** 2;
    variance /= (n - 1);
    const std = Math.sqrt(variance);
    const h = 1.06 * std * Math.pow(n, -0.2);

    if (h <= 0) return new Float64Array(numPoints);

    const kde = new Float64Array(numPoints);
    const step = (xMax - xMin) / numPoints;
    const coeff = 1 / (n * h * Math.sqrt(2 * Math.PI));

    for (let i = 0; i < numPoints; i++) {
      const x = xMin + (i + 0.5) * step;
      let sum = 0;
      for (let j = 0; j < n; j++) {
        const u = (x - values[j]) / h;
        sum += Math.exp(-0.5 * u * u);
      }
      kde[i] = coeff * sum;
    }
    return kde;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — GATE STATISTICS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // For each gate, compute:
  //   - Event count & percentage of parent
  //   - For each fluorescence parameter:
  //     * Mean Fluorescence Intensity (MFI)
  //     * Median Fluorescence Intensity
  //     * Geometric Mean (standard in flow cytometry)
  //     * Coefficient of Variation (CV = stdev/mean × 100)
  //     * Min, Max, percentiles (25th, 75th)
  //   - % GFP+ (or any fluorochrome) above threshold
  //   - Robust statistics (trimmed mean, MAD)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Compute comprehensive statistics for a gate.
   *
   * @param {Object} fcsData — Parsed FCS data
   * @param {Object} gate — Gate object with eventIndices
   * @param {string[]} fluoParams — Fluorescence parameters to analyze (e.g. ['FITC-A', 'PE-A'])
   * @param {Object} thresholds — { 'FITC-A': 1000, ... } for %+ calculations
   * @returns {Object} Gate statistics
   */
  function absoluteUnitsCore() {
    if (typeof AbsoluteUnitsCore !== 'undefined') return AbsoluteUnitsCore;
    if (typeof globalThis !== 'undefined' && globalThis.AbsoluteUnitsCore) return globalThis.AbsoluteUnitsCore;
    return null;
  }

  function calibrateDistribution(values, calibration, assay) {
    const core = absoluteUnitsCore();
    if (!core) throw new Error('AbsoluteUnitsCore is not loaded');
    return core.convertDistribution(values, calibration, assay || (calibration && calibration.assay) || {});
  }

  function computeGateStats(fcsData, gate, fluoParams, thresholds, calibration) {
    const events = fcsData.events;
    const indices = gate.eventIndices;
    const n = indices.length;

    const result = {
      gateId: gate.id,
      gateName: gate.name,
      eventCount: n,
      totalEvents: events.length,
      percentage: (n / Math.max(events.length, 1)) * 100,
      paramStats: {},
    };

    for (const paramName of (fluoParams || [])) {
      const pIdx = fcsData.parameters.findIndex(p =>
        p.name.toUpperCase() === paramName.toUpperCase() ||
        p.stain.toUpperCase() === paramName.toUpperCase()
      );
      if (pIdx < 0) continue;

      // Extract values for gated events
      const vals = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        vals[i] = events[indices[i]][pIdx];
      }

      // Sort for percentile calculations
      const sorted = Float64Array.from(vals).sort();

      // Basic statistics
      let sum = 0, sumSq = 0, sumLog = 0, logCount = 0;
      let min = Infinity, max = -Infinity;
      for (let i = 0; i < n; i++) {
        sum += vals[i];
        sumSq += vals[i] * vals[i];
        if (vals[i] < min) min = vals[i];
        if (vals[i] > max) max = vals[i];
        if (vals[i] > 0) { sumLog += Math.log(vals[i]); logCount++; }
      }

      const mean = n > 0 ? sum / n : 0;
      const variance = n > 1 ? (sumSq - sum * sum / n) / (n - 1) : 0;
      const stdev = Math.sqrt(Math.max(variance, 0));
      const cv = mean !== 0 ? (stdev / Math.abs(mean)) * 100 : 0;
      const geoMean = logCount > 0 ? Math.exp(sumLog / logCount) : 0;
      const median = _percentile(sorted, 0.5);
      const p25 = _percentile(sorted, 0.25);
      const p75 = _percentile(sorted, 0.75);
      const iqr = p75 - p25;

      // Robust statistics
      const mad = _medianAbsoluteDeviation(sorted, median);
      const rCV = median !== 0 ? (mad * 1.4826 / Math.abs(median)) * 100 : 0;

      // Threshold-based: % positive
      const thresh = thresholds?.[paramName] ?? thresholds?.[paramName.toUpperCase()] ?? null;
      let positiveCount = 0;
      let positiveMFI = 0;
      if (thresh !== null) {
        for (let i = 0; i < n; i++) {
          if (vals[i] >= thresh) {
            positiveCount++;
            positiveMFI += vals[i];
          }
        }
        positiveMFI = positiveCount > 0 ? positiveMFI / positiveCount : 0;
      }

      result.paramStats[paramName] = {
        count: n,
        mean,
        median,
        geoMean,
        stdev,
        cv,
        min: n > 0 ? min : 0,
        max: n > 0 ? max : 0,
        p25,
        p75,
        iqr,
        mad,
        rCV,
        mfi: mean,  // MFI = Mean Fluorescence Intensity
        threshold: thresh,
        positiveCount,
        positivePercent: (positiveCount / Math.max(n, 1)) * 100,
        positiveMFI,
        negativeCount: n - positiveCount,
        negativePercent: ((n - positiveCount) / Math.max(n, 1)) * 100,
      };
      if (calibration) {
        result.paramStats[paramName].absolute = calibrateDistribution(Array.from(vals), calibration, calibration.assay || {});
      }
    }

    gate.stats = result;
    return result;
  }

  /**
   * Compute percentile from a sorted array.
   */
  function _percentile(sorted, p) {
    if (sorted.length === 0) return 0;
    const idx = p * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (idx - lo) * (sorted[hi] - sorted[lo]);
  }

  /**
   * Median Absolute Deviation (robust spread metric).
   */
  function _medianAbsoluteDeviation(sorted, median) {
    if (sorted.length === 0) return 0;
    const deviations = Float64Array.from(sorted, v => Math.abs(v - median)).sort();
    return _percentile(deviations, 0.5);
  }

  /**
   * Quick summary: calculate % GFP+ directly (convenience method).
   *
   * @param {Object} fcsData
   * @param {string} paramName — e.g. 'FITC-A' or 'GFP'
   * @param {number} threshold
   * @param {number[]|null} eventIndices — gated subset (null = all)
   * @returns {Object} { total, positive, negative, pctPositive, mfiPositive, mfiNegative }
   */
  function calculatePositivePercent(fcsData, paramName, threshold, eventIndices) {
    const pIdx = fcsData.parameters.findIndex(p =>
      p.name.toUpperCase() === paramName.toUpperCase() ||
      p.stain.toUpperCase() === paramName.toUpperCase()
    );
    if (pIdx < 0) throw new Error(`Parameter "${paramName}" not found`);

    const indices = eventIndices || Array.from({ length: fcsData.events.length }, (_, i) => i);
    let positive = 0, sumPos = 0, sumNeg = 0, negCount = 0;

    for (const idx of indices) {
      const v = fcsData.events[idx][pIdx];
      if (v >= threshold) { positive++; sumPos += v; }
      else { negCount++; sumNeg += v; }
    }

    return {
      total: indices.length,
      positive,
      negative: negCount,
      pctPositive: (positive / Math.max(indices.length, 1)) * 100,
      pctNegative: (negCount / Math.max(indices.length, 1)) * 100,
      mfiPositive: positive > 0 ? sumPos / positive : 0,
      mfiNegative: negCount > 0 ? sumNeg / negCount : 0,
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — MULTI-GATE HIERARCHY (parent/child, Boolean operations)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Gating hierarchy: gates can be children of other gates.
  // A child gate operates only on events that passed the parent gate.
  //
  // Boolean gates:
  //   AND (intersection), OR (union), NOT (complement)
  //   e.g. "Lymphocytes AND GFP+" → cells in both gates
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Create a child gate within a parent gate.
   * Only events passing the parent gate are considered.
   */
  function createChildGate(parentGate, polygon, xParam, yParam, fcsData) {
    const pxIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === xParam.toUpperCase());
    const pyIdx = fcsData.parameters.findIndex(p => p.name.toUpperCase() === yParam.toUpperCase());

    // Filter: only test events in parent gate
    const parentSet = new Set(parentGate.eventIndices);
    const candidates = fcsData.events;

    const inside = [];
    // Bounding box
    let bbMinX = Infinity, bbMaxX = -Infinity, bbMinY = Infinity, bbMaxY = -Infinity;
    for (const [vx, vy] of polygon) {
      if (vx < bbMinX) bbMinX = vx; if (vx > bbMaxX) bbMaxX = vx;
      if (vy < bbMinY) bbMinY = vy; if (vy > bbMaxY) bbMaxY = vy;
    }

    for (const idx of parentGate.eventIndices) {
      const x = candidates[idx][pxIdx];
      const y = candidates[idx][pyIdx];
      if (x < bbMinX || x > bbMaxX || y < bbMinY || y > bbMaxY) continue;
      if (_windingNumber(x, y, polygon) !== 0) inside.push(idx);
    }

    const id = _nextGateId++;
    const gate = {
      id,
      name: `${parentGate.name} > Gate ${id}`,
      color: _gateColors[id % _gateColors.length],
      vertices: polygon,
      xParam, yParam, pxIdx, pyIdx,
      eventIndices: inside,
      eventCount: inside.length,
      totalEvents: parentGate.eventIndices.length,
      percentage: (inside.length / Math.max(parentGate.eventIndices.length, 1)) * 100,
      parentGateId: parentGate.id,
      stats: null,
    };

    _gates.push(gate);
    return gate;
  }

  /**
   * Boolean gate operations.
   */
  function booleanGate(op, gateA, gateB, name) {
    const id = _nextGateId++;
    let indices;

    if (op === 'AND') {
      const setB = new Set(gateB.eventIndices);
      indices = gateA.eventIndices.filter(i => setB.has(i));
    } else if (op === 'OR') {
      const setA = new Set(gateA.eventIndices);
      indices = [...gateA.eventIndices];
      for (const i of gateB.eventIndices) {
        if (!setA.has(i)) indices.push(i);
      }
    } else if (op === 'NOT') {
      const setA = new Set(gateA.eventIndices);
      indices = Array.from({ length: gateA.totalEvents }, (_, i) => i).filter(i => !setA.has(i));
    } else {
      throw new Error(`Unknown boolean operation: ${op}`);
    }

    const gate = {
      id,
      name: name || `${op}(${gateA.name}, ${gateB ? gateB.name : ''})`,
      color: _gateColors[id % _gateColors.length],
      vertices: [],
      xParam: gateA.xParam, yParam: gateA.yParam,
      pxIdx: gateA.pxIdx, pyIdx: gateA.pyIdx,
      eventIndices: indices,
      eventCount: indices.length,
      totalEvents: gateA.totalEvents,
      percentage: (indices.length / Math.max(gateA.totalEvents, 1)) * 100,
      parentGateId: null,
      stats: null,
      booleanOp: op,
      sourceGates: [gateA.id, gateB ? gateB.id : null],
    };

    _gates.push(gate);
    return gate;
  }

  /**
   * Get all gates.
   */
  function getGates() { return [..._gates]; }

  /**
   * Get gate by ID.
   */
  function getGateById(id) { return _gates.find(g => g.id === id) || null; }

  /**
   * Remove a gate and its children.
   */
  function removeGate(id) {
    const descendants = new Set();
    function collectDescendants(gid) {
      descendants.add(gid);
      for (const g of _gates) {
        if (g.parentGateId === gid) collectDescendants(g.id);
      }
    }
    collectDescendants(id);
    _gates = _gates.filter(g => !descendants.has(g.id));
  }

  /**
   * Clear all gates.
   */
  function clearGates() {
    _gates = [];
    _nextGateId = 1;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PANEL UI (5 tabs: Import | Scatter | Gates | Histogram | Statistics)
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _fcsData = null;
  let _currentPlotState = null;
  let _activeTab = 'import';
  let _currentThreshold = null;
  let _compensatedEvents = null;

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'fcs-panel';
    _panel.className = 'fcs-panel';
    _panel.innerHTML = `
      <div class="fcs-header">
        <span class="fcs-title">🔬 Flow Cytometry — FCS Analysis</span>
        <div class="fcs-toolbar">
          <div class="fcs-tab-group">
            <button class="fcs-tab active" data-tab="import">Importar</button>
            <button class="fcs-tab" data-tab="scatter">Scatter Plot</button>
            <button class="fcs-tab" data-tab="gates">Gates</button>
            <button class="fcs-tab" data-tab="histogram">Histograma</button>
            <button class="fcs-tab" data-tab="stats">Estadísticas</button>
          </div>
          <button class="fcs-close" id="fcs-close">✕</button>
        </div>
      </div>
      <div class="fcs-body">

        <!-- ═══ Import Tab ═══ -->
        <div class="fcs-tab-content active" id="fcs-tc-import">
          <div class="fcs-main">
            <div class="fcs-import-area">
              <div class="fcs-drop-zone" id="fcs-drop-zone">
                <div class="fcs-drop-icon">🔬</div>
                <p class="fcs-drop-title">Arrastra archivos .fcs aquí</p>
                <p class="fcs-drop-sub">Estándar Flow Cytometry (ISAC)</p>
                <div class="fcs-format-list">
                  <div class="fcs-format"><b>FCS 2.0</b> — Legacy format</div>
                  <div class="fcs-format"><b>FCS 3.0</b> — Standard format (most cytometers)</div>
                  <div class="fcs-format"><b>FCS 3.1</b> — Latest ISAC standard</div>
                </div>
                <input type="file" id="fcs-file-input" accept=".fcs" style="display:none"/>
                <button class="fcs-btn fcs-btn-primary" id="fcs-btn-browse">📁 Seleccionar archivo .fcs</button>
              </div>
              <div id="fcs-import-status" class="fcs-import-status"></div>
            </div>
            <div id="fcs-data-preview" class="fcs-data-preview"></div>
          </div>
          <div class="fcs-sidebar">
            <div class="fcs-section">
              <div class="fcs-section-head">Información del archivo</div>
              <div id="fcs-file-info" class="fcs-info-body"><p class="fcs-muted">Ningún archivo cargado</p></div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Parámetros detectados</div>
              <div id="fcs-params-list" class="fcs-info-body"><p class="fcs-muted">—</p></div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Compensación</div>
              <div id="fcs-comp-info" class="fcs-info-body"><p class="fcs-muted">—</p></div>
              <div style="padding:4px 8px"><button class="fcs-btn fcs-btn-sm" id="fcs-btn-compensate" disabled>⚡ Aplicar compensación</button></div>
            </div>
          </div>
        </div>

        <!-- ═══ Scatter Plot Tab ═══ -->
        <div class="fcs-tab-content" id="fcs-tc-scatter">
          <div class="fcs-main">
            <div class="fcs-form-row">
              <label>X-axis</label>
              <select id="fcs-scatter-x" class="fcs-select"><option>FSC-A</option></select>
              <label>Y-axis</label>
              <select id="fcs-scatter-y" class="fcs-select"><option>SSC-A</option></select>
              <label><input type="checkbox" id="fcs-scatter-logx"> Log X</label>
              <label><input type="checkbox" id="fcs-scatter-logy"> Log Y</label>
              <button class="fcs-btn fcs-btn-primary" id="fcs-btn-scatter">📊 Render</button>
              <button class="fcs-btn fcs-btn-gate" id="fcs-btn-lasso" title="Activar modo lasso para gating">✏️ Lasso Gate</button>
            </div>
            <canvas id="fcs-scatter-canvas" class="fcs-canvas" width="800" height="550"></canvas>
          </div>
          <div class="fcs-sidebar">
            <div class="fcs-section">
              <div class="fcs-section-head">Plot Info</div>
              <div id="fcs-scatter-info" class="fcs-info-body"><p class="fcs-muted">Renderiza un scatter plot primero</p></div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Gates activos</div>
              <div id="fcs-scatter-gates" class="fcs-info-body"><p class="fcs-muted">Sin gates</p></div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Presets</div>
              <div class="fcs-presets" id="fcs-scatter-presets">
                <button class="fcs-btn fcs-btn-sm" data-preset="fsc-ssc">FSC-A / SSC-A</button>
                <button class="fcs-btn fcs-btn-sm" data-preset="fsc-h-w">FSC-H / FSC-W</button>
                <button class="fcs-btn fcs-btn-sm" data-preset="gfp-ssc">FITC / SSC-A</button>
              </div>
            </div>
          </div>
        </div>

        <!-- ═══ Gates Tab ═══ -->
        <div class="fcs-tab-content" id="fcs-tc-gates">
          <div class="fcs-main">
            <div class="fcs-gate-toolbar">
              <button class="fcs-btn fcs-btn-sm" id="fcs-btn-clear-gates">🗑️ Limpiar gates</button>
              <button class="fcs-btn fcs-btn-sm" id="fcs-btn-export-gates">💾 Exportar gates</button>
            </div>
            <div id="fcs-gate-list" class="fcs-gate-list">
              <p class="fcs-muted">No hay gates definidos. Usa el modo Lasso en el Scatter Plot para crear gates.</p>
            </div>
            <div id="fcs-gate-detail" class="fcs-gate-detail"></div>
          </div>
          <div class="fcs-sidebar">
            <div class="fcs-section">
              <div class="fcs-section-head">Jerarquía de gates</div>
              <div id="fcs-gate-tree" class="fcs-info-body"><p class="fcs-muted">—</p></div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Operaciones booleanas</div>
              <div class="fcs-bool-ops">
                <select id="fcs-bool-gate-a" class="fcs-select fcs-select-sm"></select>
                <select id="fcs-bool-op" class="fcs-select fcs-select-sm">
                  <option value="AND">AND ∩</option>
                  <option value="OR">OR ∪</option>
                  <option value="NOT">NOT ¬</option>
                </select>
                <select id="fcs-bool-gate-b" class="fcs-select fcs-select-sm"></select>
                <button class="fcs-btn fcs-btn-sm" id="fcs-btn-bool-apply">Aplicar</button>
              </div>
            </div>
          </div>
        </div>

        <!-- ═══ Histogram Tab ═══ -->
        <div class="fcs-tab-content" id="fcs-tc-histogram">
          <div class="fcs-main">
            <div class="fcs-form-row">
              <label>Parámetro</label>
              <select id="fcs-hist-param" class="fcs-select"><option>FITC-A</option></select>
              <label>Gate</label>
              <select id="fcs-hist-gate" class="fcs-select"><option value="">Todos los eventos</option></select>
              <label>Bins</label>
              <input type="number" id="fcs-hist-bins" class="fcs-input-sm" value="256" min="50" max="1000"/>
              <label><input type="checkbox" id="fcs-hist-logx" checked> Log X</label>
              <label><input type="checkbox" id="fcs-hist-kde"> KDE</label>
              <button class="fcs-btn fcs-btn-primary" id="fcs-btn-histogram">📊 Histograma</button>
            </div>
            <div class="fcs-threshold-row">
              <label>Threshold GFP+</label>
              <input type="range" id="fcs-threshold-slider" class="fcs-slider" min="0" max="100" value="50"/>
              <input type="number" id="fcs-threshold-value" class="fcs-input-sm" value="1000" min="0"/>
              <button class="fcs-btn fcs-btn-sm" id="fcs-btn-set-threshold">Aplicar umbral</button>
            </div>
            <canvas id="fcs-hist-canvas" class="fcs-canvas" width="800" height="450"></canvas>
          </div>
          <div class="fcs-sidebar">
            <div class="fcs-section">
              <div class="fcs-section-head">Resultado % positivo</div>
              <div id="fcs-hist-positive" class="fcs-info-body fcs-big-stat">
                <p class="fcs-muted">Establece un threshold y renderiza</p>
              </div>
            </div>
            <div class="fcs-section">
              <div class="fcs-section-head">Distribución</div>
              <div id="fcs-hist-dist-info" class="fcs-info-body"><p class="fcs-muted">—</p></div>
            </div>
          </div>
        </div>

        <!-- ═══ Statistics Tab ═══ -->
        <div class="fcs-tab-content" id="fcs-tc-stats">
          <div class="fcs-main">
            <div class="fcs-form-row">
              <label>Gate</label>
              <select id="fcs-stats-gate" class="fcs-select"><option value="">Todos los eventos</option></select>
              <label>Parámetros fluor.</label>
              <select id="fcs-stats-params" class="fcs-select" multiple></select>
              <button class="fcs-btn fcs-btn-primary" id="fcs-btn-compute-stats">📈 Calcular</button>
              <button class="fcs-btn fcs-btn-sm" id="fcs-btn-export-stats">💾 Exportar CSV</button>
            </div>
            <div id="fcs-stats-table-container" class="fcs-stats-table-container">
              <p class="fcs-muted">Selecciona un gate y parámetros para calcular estadísticas.</p>
            </div>
          </div>
          <div class="fcs-sidebar">
            <div class="fcs-section">
              <div class="fcs-section-head">Resumen rápido</div>
              <div id="fcs-stats-summary" class="fcs-info-body"><p class="fcs-muted">—</p></div>
            </div>
          </div>
        </div>

      </div><!-- end fcs-body -->
    `;

    document.querySelector('.main-content').appendChild(_panel);
    _injectCSS();
    _bindEvents();
    _log('Panel initialized');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8b — EVENT BINDINGS
  // ═══════════════════════════════════════════════════════════════════════════

  function _bindEvents() {
    // ── Close button ──
    _panel.querySelector('#fcs-close').addEventListener('click', hide);

    // ── Tab switching ──
    _panel.querySelectorAll('.fcs-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.fcs-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.fcs-tab-content').forEach(tc => tc.classList.remove('active'));
        tab.classList.add('active');
        const target = tab.dataset.tab;
        _panel.querySelector(`#fcs-tc-${target}`).classList.add('active');
        _activeTab = target;
      });
    });

    // ── Import: browse button ──
    _panel.querySelector('#fcs-btn-browse').addEventListener('click', () => {
      _panel.querySelector('#fcs-file-input').click();
    });

    // ── Import: file input ──
    _panel.querySelector('#fcs-file-input').addEventListener('change', e => {
      if (e.target.files.length > 0) _loadFCSFile(e.target.files[0]);
    });

    // ── Import: drag & drop ──
    const dropZone = _panel.querySelector('#fcs-drop-zone');
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('fcs-dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('fcs-dragover'));
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.classList.remove('fcs-dragover');
      if (e.dataTransfer.files.length > 0) _loadFCSFile(e.dataTransfer.files[0]);
    });

    // ── Compensation button ──
    _panel.querySelector('#fcs-btn-compensate').addEventListener('click', () => {
      if (!_fcsData) return;
      _compensatedEvents = applyCompensation(_fcsData);
      _fcsData.events = _compensatedEvents;
      _setStatus('Compensación aplicada');
      _panel.querySelector('#fcs-comp-info').innerHTML = '<p style="color:#3fb950">✅ Compensación aplicada</p>';
    });

    // ── Scatter: render ──
    _panel.querySelector('#fcs-btn-scatter').addEventListener('click', _renderScatterFromUI);

    // ── Scatter: lasso toggle ──
    _panel.querySelector('#fcs-btn-lasso').addEventListener('click', () => {
      _gatingModeActive = !_gatingModeActive;
      const btn = _panel.querySelector('#fcs-btn-lasso');
      btn.classList.toggle('fcs-btn-active', _gatingModeActive);
      btn.textContent = _gatingModeActive ? '✏️ Lasso ON' : '✏️ Lasso Gate';
      const canvas = _panel.querySelector('#fcs-scatter-canvas');
      if (canvas) canvas.style.cursor = _gatingModeActive ? 'crosshair' : 'default';
    });

    // ── Scatter: presets ──
    _panel.querySelector('#fcs-scatter-presets').addEventListener('click', e => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      const preset = btn.dataset.preset;
      const xSel = _panel.querySelector('#fcs-scatter-x');
      const ySel = _panel.querySelector('#fcs-scatter-y');
      if (preset === 'fsc-ssc') { _setSelectValue(xSel, 'FSC-A'); _setSelectValue(ySel, 'SSC-A'); }
      else if (preset === 'fsc-h-w') { _setSelectValue(xSel, 'FSC-H'); _setSelectValue(ySel, 'FSC-W'); }
      else if (preset === 'gfp-ssc') { _setSelectValue(xSel, 'FITC-A'); _setSelectValue(ySel, 'SSC-A'); }
      _renderScatterFromUI();
    });

    // ── Histogram: render ──
    _panel.querySelector('#fcs-btn-histogram').addEventListener('click', _renderHistogramFromUI);

    // ── Histogram: threshold slider ──
    _panel.querySelector('#fcs-threshold-slider').addEventListener('input', e => {
      // Map 0-100 slider to exponential range (1 to max param value)
      const pct = parseFloat(e.target.value);
      const maxVal = _getMaxParamValue();
      const thresh = Math.pow(10, (pct / 100) * Math.log10(Math.max(maxVal, 10)));
      _panel.querySelector('#fcs-threshold-value').value = Math.round(thresh);
    });

    _panel.querySelector('#fcs-btn-set-threshold').addEventListener('click', () => {
      _currentThreshold = parseFloat(_panel.querySelector('#fcs-threshold-value').value) || null;
      _renderHistogramFromUI();
    });

    // ── Gates: clear ──
    _panel.querySelector('#fcs-btn-clear-gates').addEventListener('click', () => {
      clearGates();
      _updateGateListUI();
      _setStatus('Gates eliminados');
    });

    // ── Gates: export ──
    _panel.querySelector('#fcs-btn-export-gates').addEventListener('click', _exportGates);

    // ── Boolean gate ──
    _panel.querySelector('#fcs-btn-bool-apply').addEventListener('click', () => {
      const op = _panel.querySelector('#fcs-bool-op').value;
      const aId = parseInt(_panel.querySelector('#fcs-bool-gate-a').value);
      const bId = parseInt(_panel.querySelector('#fcs-bool-gate-b').value);
      const gA = getGateById(aId);
      const gB = getGateById(bId);
      if (!gA) return;
      booleanGate(op, gA, op !== 'NOT' ? gB : null);
      _updateGateListUI();
    });

    // ── Stats: compute ──
    _panel.querySelector('#fcs-btn-compute-stats').addEventListener('click', _computeStatsFromUI);

    // ── Stats: export CSV ──
    _panel.querySelector('#fcs-btn-export-stats').addEventListener('click', _exportStatsCSV);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8c — UI HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function _loadFCSFile(file) {
    if (!file.name.toLowerCase().endsWith('.fcs')) {
      _setImportStatus('❌ El archivo debe tener extensión .fcs', 'error');
      return;
    }

    _setImportStatus('⏳ Leyendo archivo...', 'info');

    const reader = new FileReader();
    reader.onload = () => {
      try {
        _fcsData = parseFCS(reader.result);
        _compensatedEvents = null;
        _setImportStatus(`✅ ${file.name} cargado — ${_fcsData.numEvents.toLocaleString()} eventos × ${_fcsData.numParams} parámetros`, 'success');
        _populateUI();
      } catch (err) {
        _setImportStatus(`❌ Error: ${err.message}`, 'error');
        _log(`Parse error: ${err.message}`);
      }
    };
    reader.onerror = () => _setImportStatus('❌ Error leyendo archivo', 'error');
    reader.readAsArrayBuffer(file);
  }

  function _populateUI() {
    if (!_fcsData) return;

    // File info
    const fi = _panel.querySelector('#fcs-file-info');
    fi.innerHTML = `
      <div class="fcs-kv"><span>Versión</span><span>${_fcsData.version}</span></div>
      <div class="fcs-kv"><span>Eventos</span><span>${_fcsData.numEvents.toLocaleString()}</span></div>
      <div class="fcs-kv"><span>Parámetros</span><span>${_fcsData.numParams}</span></div>
      <div class="fcs-kv"><span>Cytometer</span><span>${_fcsData.text['$CYT'] || _fcsData.text['$SRC'] || '—'}</span></div>
      <div class="fcs-kv"><span>Date</span><span>${_fcsData.text['$DATE'] || '—'}</span></div>
      <div class="fcs-kv"><span>Sample</span><span>${_fcsData.text['$SMNO'] || _fcsData.text['$SRC'] || '—'}</span></div>
    `;

    // Parameters list
    const pl = _panel.querySelector('#fcs-params-list');
    pl.innerHTML = _fcsData.parameters.map(p => {
      const type = classifyParam(p.name);
      const icon = type === 'scatter' ? '⚪' : type === 'fluorescence' ? '🟢' : type === 'time' ? '⏱️' : '🔵';
      return `<div class="fcs-kv"><span>${icon} ${p.name}</span><span>${p.stain || '—'} (${p.bits}b, R=${p.range})</span></div>`;
    }).join('');

    // Compensation info
    const comp = _fcsData.compensationMatrix;
    const ci = _panel.querySelector('#fcs-comp-info');
    if (comp) {
      ci.innerHTML = `<p style="color:#d29922">⚠️ Spillover matrix ${comp.n}×${comp.n} detectada</p>
        <div class="fcs-kv"><span>Canales</span><span>${comp.channels.join(', ')}</span></div>`;
      _panel.querySelector('#fcs-btn-compensate').disabled = false;
    } else {
      ci.innerHTML = '<p class="fcs-muted">No hay matriz de compensación en el archivo</p>';
    }

    // Populate parameter selects
    _populateParamSelects();

    // Data preview — first 20 events
    _renderDataPreview();
  }

  function _populateParamSelects() {
    if (!_fcsData) return;
    const names = _fcsData.parameters.map(p => p.name);

    ['#fcs-scatter-x', '#fcs-scatter-y', '#fcs-hist-param'].forEach(sel => {
      const el = _panel.querySelector(sel);
      if (!el) return;
      el.innerHTML = names.map(n => `<option value="${n}">${n}</option>`).join('');
    });

    // Default scatter axes
    const xSel = _panel.querySelector('#fcs-scatter-x');
    const ySel = _panel.querySelector('#fcs-scatter-y');
    _setSelectValue(xSel, 'FSC-A');
    _setSelectValue(ySel, 'SSC-A');

    // Default histogram to first fluorescence param
    const firstFluo = names.find(n => classifyParam(n) === 'fluorescence');
    if (firstFluo) _setSelectValue(_panel.querySelector('#fcs-hist-param'), firstFluo);

    // Stats multi-select: fluorescence params
    const statsP = _panel.querySelector('#fcs-stats-params');
    if (statsP) {
      statsP.innerHTML = names
        .filter(n => classifyParam(n) === 'fluorescence')
        .map(n => `<option value="${n}" selected>${n}</option>`)
        .join('');
    }
  }

  function _setSelectValue(sel, val) {
    if (!sel) return;
    for (const opt of sel.options) {
      if (opt.value.toUpperCase() === val.toUpperCase()) { sel.value = opt.value; return; }
    }
  }

  function _renderDataPreview() {
    const el = _panel.querySelector('#fcs-data-preview');
    if (!el || !_fcsData) return;

    const maxPreview = 20;
    const params = _fcsData.parameters;
    const events = _fcsData.events.slice(0, maxPreview);

    let html = '<table class="fcs-preview-table"><thead><tr>';
    html += '<th>#</th>';
    for (const p of params) html += `<th>${p.name}</th>`;
    html += '</tr></thead><tbody>';
    events.forEach((ev, i) => {
      html += '<tr>';
      html += `<td>${i + 1}</td>`;
      for (let p = 0; p < params.length; p++) {
        html += `<td>${ev[p].toFixed(1)}</td>`;
      }
      html += '</tr>';
    });
    html += '</tbody></table>';
    el.innerHTML = html;
  }

  function _renderScatterFromUI() {
    if (!_fcsData) { _setStatus('Carga un archivo FCS primero'); return; }

    const xParam = _panel.querySelector('#fcs-scatter-x').value;
    const yParam = _panel.querySelector('#fcs-scatter-y').value;
    const xLog = _panel.querySelector('#fcs-scatter-logx').checked;
    const yLog = _panel.querySelector('#fcs-scatter-logy').checked;
    const canvas = _panel.querySelector('#fcs-scatter-canvas');

    _currentPlotState = renderScatter(canvas, _fcsData, xParam, yParam, {
      xLog, yLog,
      gatePolygons: _gates.filter(g => g.xParam.toUpperCase() === xParam.toUpperCase() && g.yParam.toUpperCase() === yParam.toUpperCase()),
    });

    // Bind lasso if gating mode active
    bindLasso(canvas, _currentPlotState, _fcsData, gate => {
      _updateGateListUI();
      // Re-render scatter with gate overlay
      _renderScatterFromUI();
    });

    // Update scatter info
    const info = _panel.querySelector('#fcs-scatter-info');
    if (_currentPlotState) {
      info.innerHTML = `
        <div class="fcs-kv"><span>X</span><span>${xParam}${xLog ? ' (log)' : ''}</span></div>
        <div class="fcs-kv"><span>Y</span><span>${yParam}${yLog ? ' (log)' : ''}</span></div>
        <div class="fcs-kv"><span>Eventos</span><span>${_fcsData.numEvents.toLocaleString()}</span></div>
        <div class="fcs-kv"><span>Gates</span><span>${_gates.length}</span></div>
      `;
    }

    // Update gates sidebar on scatter tab
    _updateScatterGatesSidebar();
  }

  function _updateScatterGatesSidebar() {
    const el = _panel.querySelector('#fcs-scatter-gates');
    if (!el) return;
    if (_gates.length === 0) {
      el.innerHTML = '<p class="fcs-muted">Sin gates — activa Lasso y dibuja en el scatter</p>';
      return;
    }
    el.innerHTML = _gates.map(g => `
      <div class="fcs-gate-item" data-gate-id="${g.id}">
        <span class="fcs-gate-color" style="background:${g.color}"></span>
        <span class="fcs-gate-name">${g.name}</span>
        <span class="fcs-gate-pct">${g.percentage.toFixed(1)}%</span>
        <span class="fcs-gate-count">(${g.eventCount.toLocaleString()})</span>
      </div>
    `).join('');
  }

  function _renderHistogramFromUI() {
    if (!_fcsData) { _setStatus('Carga un archivo FCS primero'); return; }

    const paramName = _panel.querySelector('#fcs-hist-param').value;
    const gateId = _panel.querySelector('#fcs-hist-gate').value;
    const bins = parseInt(_panel.querySelector('#fcs-hist-bins').value) || 256;
    const logX = _panel.querySelector('#fcs-hist-logx').checked;
    const kde = _panel.querySelector('#fcs-hist-kde').checked;
    const canvas = _panel.querySelector('#fcs-hist-canvas');

    let eventIndices = null;
    if (gateId) {
      const gate = getGateById(parseInt(gateId));
      if (gate) eventIndices = gate.eventIndices;
    }

    const threshold = _currentThreshold;

    // Render main histogram
    const histState = renderHistogram(canvas, _fcsData, paramName, {
      bins, logX, kde, eventIndices, threshold,
    });

    // Update positive % display
    if (threshold !== null) {
      const result = calculatePositivePercent(_fcsData, paramName, threshold, eventIndices);
      const posEl = _panel.querySelector('#fcs-hist-positive');
      posEl.innerHTML = `
        <div class="fcs-big-number ${result.pctPositive >= 50 ? 'fcs-positive' : 'fcs-negative'}">
          ${result.pctPositive.toFixed(2)}% <span class="fcs-plus">+</span>
        </div>
        <div class="fcs-kv"><span>Positivos</span><span>${result.positive.toLocaleString()} eventos</span></div>
        <div class="fcs-kv"><span>Negativos</span><span>${result.negative.toLocaleString()} eventos</span></div>
        <div class="fcs-kv"><span>MFI (+)</span><span>${result.mfiPositive.toFixed(1)}</span></div>
        <div class="fcs-kv"><span>MFI (−)</span><span>${result.mfiNegative.toFixed(1)}</span></div>
        <div class="fcs-kv"><span>Threshold</span><span>${threshold.toLocaleString()}</span></div>
      `;
    }

    // Distribution info
    if (histState) {
      const distEl = _panel.querySelector('#fcs-hist-dist-info');
      distEl.innerHTML = `
        <div class="fcs-kv"><span>Bins</span><span>${bins}</span></div>
        <div class="fcs-kv"><span>Escala X</span><span>${logX ? 'Log10' : 'Lineal'}</span></div>
        <div class="fcs-kv"><span>Eventos</span><span>${histState.totalEvents.toLocaleString()}</span></div>
      `;
    }
  }

  function _computeStatsFromUI() {
    if (!_fcsData) { _setStatus('Carga un archivo FCS primero'); return; }

    const gateId = _panel.querySelector('#fcs-stats-gate').value;
    const paramsSel = _panel.querySelector('#fcs-stats-params');
    const selectedParams = Array.from(paramsSel.selectedOptions).map(o => o.value);

    if (selectedParams.length === 0) { _setStatus('Selecciona al menos un parámetro'); return; }

    // Build thresholds from current threshold
    const thresholds = {};
    if (_currentThreshold !== null) {
      for (const p of selectedParams) thresholds[p] = _currentThreshold;
    }

    let gate;
    if (gateId) {
      gate = getGateById(parseInt(gateId));
    } else {
      // "All events" pseudo-gate
      gate = {
        id: 0,
        name: 'Todos los eventos',
        eventIndices: Array.from({ length: _fcsData.events.length }, (_, i) => i),
        eventCount: _fcsData.events.length,
        totalEvents: _fcsData.events.length,
        percentage: 100,
      };
    }

    if (!gate) return;

    const stats = computeGateStats(_fcsData, gate, selectedParams, thresholds);
    _renderStatsTable(stats, selectedParams);

    // Summary
    const summaryEl = _panel.querySelector('#fcs-stats-summary');
    summaryEl.innerHTML = `
      <div class="fcs-kv"><span>Gate</span><span>${stats.gateName}</span></div>
      <div class="fcs-kv"><span>Eventos</span><span>${stats.eventCount.toLocaleString()}</span></div>
      <div class="fcs-kv"><span>% del total</span><span>${stats.percentage.toFixed(2)}%</span></div>
    `;
  }

  function _renderStatsTable(stats, params) {
    const container = _panel.querySelector('#fcs-stats-table-container');

    let html = '<table class="fcs-stats-table"><thead><tr><th>Parámetro</th><th>MFI</th><th>Mediana</th><th>Geo. Mean</th>';
    html += '<th>StDev</th><th>CV%</th><th>Min</th><th>Max</th><th>P25</th><th>P75</th><th>IQR</th>';
    if (_currentThreshold !== null) html += '<th>%+</th><th>MFI+</th>';
    html += '</tr></thead><tbody>';

    for (const p of params) {
      const s = stats.paramStats[p];
      if (!s) continue;
      const color = FLUORO_COLORS[p.toUpperCase()] || '#8b949e';
      html += `<tr>`;
      html += `<td><span class="fcs-color-dot" style="background:${color}"></span>${p}</td>`;
      html += `<td>${s.mfi.toFixed(1)}</td>`;
      html += `<td>${s.median.toFixed(1)}</td>`;
      html += `<td>${s.geoMean.toFixed(1)}</td>`;
      html += `<td>${s.stdev.toFixed(1)}</td>`;
      html += `<td>${s.cv.toFixed(1)}%</td>`;
      html += `<td>${s.min.toFixed(1)}</td>`;
      html += `<td>${s.max.toFixed(1)}</td>`;
      html += `<td>${s.p25.toFixed(1)}</td>`;
      html += `<td>${s.p75.toFixed(1)}</td>`;
      html += `<td>${s.iqr.toFixed(1)}</td>`;
      if (_currentThreshold !== null) {
        html += `<td class="${s.positivePercent >= 50 ? 'fcs-stat-pos' : 'fcs-stat-neg'}">${s.positivePercent.toFixed(1)}%</td>`;
        html += `<td>${s.positiveMFI.toFixed(1)}</td>`;
      }
      html += `</tr>`;
    }

    html += '</tbody></table>';
    container.innerHTML = html;
  }

  function _updateGateListUI() {
    const el = _panel.querySelector('#fcs-gate-list');
    if (!el) return;

    if (_gates.length === 0) {
      el.innerHTML = '<p class="fcs-muted">No hay gates definidos. Usa el modo Lasso en el Scatter Plot para crear gates.</p>';
    } else {
      el.innerHTML = _gates.map(g => `
        <div class="fcs-gate-card" data-gate-id="${g.id}">
          <div class="fcs-gate-card-header">
            <span class="fcs-gate-color" style="background:${g.color}"></span>
            <strong>${g.name}</strong>
            <button class="fcs-gate-delete" data-delete-gate="${g.id}" title="Eliminar gate">✕</button>
          </div>
          <div class="fcs-gate-card-body">
            <div class="fcs-kv"><span>Eventos</span><span>${g.eventCount.toLocaleString()} / ${g.totalEvents.toLocaleString()}</span></div>
            <div class="fcs-kv"><span>Porcentaje</span><span>${g.percentage.toFixed(2)}%</span></div>
            <div class="fcs-kv"><span>Ejes</span><span>${g.xParam} / ${g.yParam}</span></div>
            ${g.parentGateId ? `<div class="fcs-kv"><span>Parent</span><span>Gate ${g.parentGateId}</span></div>` : ''}
            ${g.booleanOp ? `<div class="fcs-kv"><span>Op</span><span>${g.booleanOp}</span></div>` : ''}
          </div>
        </div>
      `).join('');

      // Bind delete buttons
      el.querySelectorAll('.fcs-gate-delete').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const gid = parseInt(btn.dataset.deleteGate);
          removeGate(gid);
          _updateGateListUI();
        });
      });
    }

    // Update gate selects
    _updateGateSelects();
    _updateScatterGatesSidebar();
  }

  function _updateGateSelects() {
    ['#fcs-hist-gate', '#fcs-stats-gate', '#fcs-bool-gate-a', '#fcs-bool-gate-b'].forEach(sel => {
      const el = _panel.querySelector(sel);
      if (!el) return;
      const old = el.value;
      const optAll = sel.includes('bool') ? '' : '<option value="">Todos los eventos</option>';
      el.innerHTML = optAll + _gates.map(g => `<option value="${g.id}">${g.name} (${g.percentage.toFixed(1)}%)</option>`).join('');
      if (old) el.value = old;
    });
  }

  function _getMaxParamValue() {
    if (!_fcsData) return 262144;
    const paramName = _panel.querySelector('#fcs-hist-param')?.value;
    if (!paramName) return 262144;
    const pIdx = _fcsData.parameters.findIndex(p => p.name === paramName);
    if (pIdx < 0) return 262144;
    return _fcsData.parameters[pIdx].range || 262144;
  }

  function _exportGates() {
    if (_gates.length === 0) return;
    const data = _gates.map(g => ({
      id: g.id, name: g.name, xParam: g.xParam, yParam: g.yParam,
      vertices: g.vertices, eventCount: g.eventCount, percentage: g.percentage,
      parentGateId: g.parentGateId, booleanOp: g.booleanOp || null,
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    _downloadBlob(blob, 'gates.json');
  }

  function _exportStatsCSV() {
    const table = _panel.querySelector('.fcs-stats-table');
    if (!table) return;

    const rows = table.querySelectorAll('tr');
    const csv = Array.from(rows).map(row => {
      return Array.from(row.querySelectorAll('th, td')).map(cell => {
        let text = cell.textContent.trim();
        if (text.includes(',') || text.includes('"')) text = `"${text.replace(/"/g, '""')}"`;
        return text;
      }).join(',');
    }).join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    _downloadBlob(blob, 'flow-cytometry-stats.csv');
  }

  function _downloadBlob(blob, filename) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function _setImportStatus(text, type) {
    const el = _panel?.querySelector('#fcs-import-status');
    if (!el) return;
    el.textContent = text;
    el.className = 'fcs-import-status';
    if (type) el.classList.add(`fcs-status-${type}`);
  }

  function _setStatus(text) {
    _log(text);
    _setImportStatus(text, 'info');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectCSS() {
    if (document.querySelector('#fcs-cytometry-css')) return;
    const style = document.createElement('style');
    style.id = 'fcs-cytometry-css';
    style.textContent = `
/* ── FCS Cytometry Panel ── */
.fcs-panel {
  display: none;
  flex-direction: column;
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background: #0d1117;
  color: #c9d1d9;
  z-index: 1500;
  font-family: 'Inter', -apple-system, 'Segoe UI', monospace;
  font-size: 13px;
  overflow: hidden;
}

.fcs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 40px;
  padding: 0 12px;
  background: #161b22;
  border-bottom: 1px solid #30363d;
  flex-shrink: 0;
}

.fcs-title {
  font-weight: 700;
  font-size: 14px;
  color: #58a6ff;
}

.fcs-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fcs-tab-group {
  display: flex;
  gap: 2px;
}

.fcs-tab {
  padding: 5px 14px;
  background: transparent;
  color: #8b949e;
  border: none;
  border-radius: 6px 6px 0 0;
  cursor: pointer;
  font-size: 12px;
  font-weight: 500;
  transition: all 0.15s;
}
.fcs-tab:hover { color: #c9d1d9; background: #21262d; }
.fcs-tab.active { color: #58a6ff; background: #0d1117; border-bottom: 2px solid #58a6ff; }

.fcs-close {
  background: transparent;
  border: none;
  color: #8b949e;
  font-size: 16px;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 4px;
}
.fcs-close:hover { background: #da3633; color: #fff; }

.fcs-body {
  flex: 1;
  overflow: hidden;
}

.fcs-tab-content {
  display: none;
  height: 100%;
}
.fcs-tab-content.active {
  display: flex;
}

.fcs-main {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.fcs-sidebar {
  width: 260px;
  flex-shrink: 0;
  overflow-y: auto;
  border-left: 1px solid #30363d;
  background: #0d1117;
}

.fcs-section {
  border-bottom: 1px solid #21262d;
}

.fcs-section-head {
  padding: 8px 10px;
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  color: #8b949e;
  background: #161b22;
  letter-spacing: 0.5px;
}

.fcs-info-body {
  padding: 6px 10px;
}

.fcs-kv {
  display: flex;
  justify-content: space-between;
  padding: 3px 0;
  font-size: 12px;
  border-bottom: 1px solid #21262d22;
}
.fcs-kv span:first-child { color: #8b949e; }
.fcs-kv span:last-child  { color: #c9d1d9; font-weight: 500; }

.fcs-muted { color: #484f58; font-style: italic; margin: 4px 0; font-size: 12px; }

/* ── Import area ── */
.fcs-import-area { display: flex; flex-direction: column; align-items: center; gap: 12px; }

.fcs-drop-zone {
  width: 100%;
  max-width: 600px;
  padding: 32px;
  border: 2px dashed #30363d;
  border-radius: 12px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
  background: #161b22;
}
.fcs-drop-zone:hover, .fcs-dragover { border-color: #58a6ff; background: #0d1117; }

.fcs-drop-icon { font-size: 48px; margin-bottom: 12px; }
.fcs-drop-title { font-size: 16px; font-weight: 600; color: #c9d1d9; margin: 8px 0; }
.fcs-drop-sub   { font-size: 12px; color: #8b949e; margin: 4px 0 12px; }

.fcs-format-list { display: flex; flex-direction: column; gap: 4px; margin: 8px 0; }
.fcs-format { font-size: 12px; color: #8b949e; }
.fcs-format b { color: #58a6ff; }

.fcs-import-status { font-size: 13px; padding: 6px 12px; border-radius: 6px; }
.fcs-status-success { background: #1b3a2a; color: #3fb950; }
.fcs-status-error   { background: #3a1b1b; color: #f85149; }
.fcs-status-info    { background: #1b2a3a; color: #58a6ff; }

/* ── Buttons ── */
.fcs-btn {
  padding: 6px 14px;
  border: 1px solid #30363d;
  border-radius: 6px;
  background: #21262d;
  color: #c9d1d9;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s;
  white-space: nowrap;
}
.fcs-btn:hover { background: #30363d; border-color: #484f58; }
.fcs-btn-primary { background: #238636; border-color: #2ea043; color: #fff; }
.fcs-btn-primary:hover { background: #2ea043; }
.fcs-btn-sm { padding: 3px 10px; font-size: 11px; }
.fcs-btn-gate { background: #1f3a5f; border-color: #388bfd; color: #58a6ff; }
.fcs-btn-gate:hover { background: #264f78; }
.fcs-btn-active { background: #58a6ff !important; color: #0d1117 !important; font-weight: 700; }

/* ── Form ── */
.fcs-form-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 0;
  flex-wrap: wrap;
}
.fcs-form-row label { font-size: 12px; color: #8b949e; font-weight: 500; }

.fcs-select {
  padding: 4px 8px;
  background: #161b22;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  font-size: 12px;
}
.fcs-select-sm { max-width: 160px; font-size: 11px; }

.fcs-input-sm {
  width: 70px;
  padding: 4px 6px;
  background: #161b22;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  font-size: 12px;
}

.fcs-slider {
  width: 160px;
  accent-color: #58a6ff;
}

.fcs-threshold-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 0 8px;
}
.fcs-threshold-row label { font-size: 12px; color: #d29922; font-weight: 600; }

/* ── Canvas ── */
.fcs-canvas {
  display: block;
  width: 100%;
  max-width: 800px;
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #0d1117;
  margin-top: 8px;
}

/* ── Data preview table ── */
.fcs-data-preview { overflow: auto; max-height: 240px; margin-top: 12px; }

.fcs-preview-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 11px;
  font-family: 'JetBrains Mono', 'Fira Code', monospace;
}
.fcs-preview-table th {
  background: #161b22;
  color: #58a6ff;
  padding: 4px 8px;
  text-align: left;
  position: sticky;
  top: 0;
  border-bottom: 1px solid #30363d;
}
.fcs-preview-table td {
  padding: 2px 8px;
  border-bottom: 1px solid #21262d;
  color: #8b949e;
}
.fcs-preview-table tr:hover td { background: #161b22; color: #c9d1d9; }

/* ── Gate list ── */
.fcs-gate-list { display: flex; flex-direction: column; gap: 8px; }

.fcs-gate-card {
  border: 1px solid #30363d;
  border-radius: 8px;
  background: #161b22;
  overflow: hidden;
}

.fcs-gate-card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: #21262d;
}

.fcs-gate-card-body { padding: 8px 10px; }

.fcs-gate-color {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  flex-shrink: 0;
}

.fcs-gate-delete {
  margin-left: auto;
  background: transparent;
  border: none;
  color: #8b949e;
  cursor: pointer;
  font-size: 14px;
}
.fcs-gate-delete:hover { color: #f85149; }

.fcs-gate-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 0;
  font-size: 12px;
}
.fcs-gate-name { flex: 1; }
.fcs-gate-pct  { color: #3fb950; font-weight: 600; }
.fcs-gate-count { color: #8b949e; font-size: 11px; }

.fcs-gate-toolbar {
  display: flex;
  gap: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid #21262d;
  margin-bottom: 8px;
}

.fcs-bool-ops {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
}

/* ── Stats table ── */
.fcs-stats-table-container { overflow: auto; }

.fcs-stats-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  font-family: 'JetBrains Mono', 'Fira Code', monospace;
}
.fcs-stats-table th {
  background: #161b22;
  color: #58a6ff;
  padding: 6px 8px;
  text-align: right;
  white-space: nowrap;
  position: sticky;
  top: 0;
  border-bottom: 1px solid #30363d;
}
.fcs-stats-table th:first-child { text-align: left; }
.fcs-stats-table td {
  padding: 5px 8px;
  text-align: right;
  border-bottom: 1px solid #21262d;
}
.fcs-stats-table td:first-child { text-align: left; }
.fcs-stats-table tr:hover td { background: #161b2288; }

.fcs-stat-pos { color: #3fb950; font-weight: 700; }
.fcs-stat-neg { color: #f85149; }

.fcs-color-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-right: 6px;
  vertical-align: middle;
}

/* ── Big stat display ── */
.fcs-big-stat { text-align: center; }

.fcs-big-number {
  font-size: 28px;
  font-weight: 800;
  padding: 12px 0 6px;
  font-family: 'JetBrains Mono', monospace;
}
.fcs-big-number.fcs-positive { color: #3fb950; }
.fcs-big-number.fcs-negative { color: #f85149; }
.fcs-plus { font-size: 18px; }

/* ── Presets ── */
.fcs-presets {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 8px 10px;
}

/* ── Gate detail ── */
.fcs-gate-detail { margin-top: 12px; }

/* ── Scrollbar ── */
.fcs-panel ::-webkit-scrollbar { width: 6px; height: 6px; }
.fcs-panel ::-webkit-scrollbar-track { background: #0d1117; }
.fcs-panel ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 3px; }
.fcs-panel ::-webkit-scrollbar-thumb:hover { background: #484f58; }
`;
    document.head.appendChild(style);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — UTILITIES & LOGGING
  // ═══════════════════════════════════════════════════════════════════════════

  function _log(msg) {
    console.log(`[FlowCytometry] ${msg}`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function show()      { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide()      { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle()    { isVisible() ? hide() : show(); }

  return {
    // Panel
    show, hide, isVisible, toggle,

    // FCS Parsing
    parseFCS,
    applyCompensation,

    // Parameters
    getParameterValues,
    classifyParam,
    logTransform,
    biexponentialTransform,

    // Scatter Plot
    renderScatter,

    // Gating
    bindLasso,
    setGatingMode,

    // Histogram
    renderHistogram,

    // Statistics
    computeGateStats,
    calibrateDistribution,
    calculatePositivePercent,

    // Gate Management
    createChildGate,
    booleanGate,
    getGates,
    getGateById,
    removeGate,
    clearGates,

    // Data access
    get fcsData()  { return _fcsData; },
    get gates()    { return [..._gates]; },
    get plotState() { return _currentPlotState; },

    // Constants
    PARAM_TYPES,
    FLUORO_COLORS,
  };
})();
