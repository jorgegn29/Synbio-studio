/* ============================================================================
   SynBio Studio — Plate Reader Integration Engine (plate-reader-engine.js)

   Feature 12.2: Plate Reader data import, analysis & visualization

   §1   BMG LABTECH XML Protocol Parser (CLARIOstar, FLUOstar, PHERAstar)
   §2   TECAN Magellan CSV Importer (Infinite, Spark)
   §3   Applied Biosystems .eds qPCR Parser (QuantStudio, StepOne)
   §4   Plate Heatmap SVG Renderer (96/384-well)
   §5   Kinetic & Endpoint Charting (Canvas 2D)
   §6   qPCR Amplification Curve Analyzer (Ct, ΔΔCt, efficiency)
   §7   Panel UI (5 tabs)
   §8   CSS
   §9   Public API

   Real instrument formats:
   ────────────────────────
   BMG LABTECH — CLARIOstar, FLUOstar Omega, PHERAstar FSX, SPECTROstar Nano
     Export: XML (MARS Data Analysis Software)
     Schema: <Testrun> → <Well> → <RawData>/<CalcData>
     Modes: Absorbance, Fluorescence Intensity/Polarization, Luminescence,
            AlphaScreen, TRF, Time-Resolved, Kinetic, Spectral scan

   TECAN Magellan — Infinite M200/M1000, Spark 10M/20M
     Export: CSV/XLSX (Magellan / SparkControl)
     Layout: Header rows → plate grid (A1-H12) → metadata

   Applied Biosystems .eds — QuantStudio 3/5/6/7, StepOnePlus
     Export: .eds (SQLite3 database) or exported .csv/.txt
     Tables: SampleSetup, AmplificationData, MeltCurveRawData,
             ResultsTable, MultiplexData
     Fields: Well, Cycle, Rn, Delta Rn, Ct, Tm, Target, Sample

   References:
   ─────────────
   - BMG LABTECH MARS: https://www.bmglabtech.com/mars-data-analysis/
   - TECAN Magellan: https://lifesciences.tecan.com/software-magellan
   - Applied Biosystems EDS format: SQLite-based, includes raw fluorescence
   - QuantStudio Design & Analysis: https://www.thermofisher.com/quantstudio
   ============================================================================ */

window.PlateReaderEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — BMG LABTECH XML PROTOCOL PARSER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // BMG LABTECH instruments (CLARIOstar, FLUOstar, PHERAstar, SPECTROstar)
  // export data via MARS Data Analysis Software as XML.
  //
  // XML schema (MARS export):
  //   <Testrun>
  //     <TestrunsettingsGene>            — Test name, date, user, protocol
  //     <PlateFormat>                    — 96/384/1536
  //     <MeasInfo>                       — Mode, wavelengths, gain, flashes
  //       <Wavelength Ex="485" Em="520"/>
  //     <Well Row="A" Col="1" Name="A1">
  //       <RawData>                      — Raw readings per cycle/point
  //       <CalcData>                     — Calculated results
  //     <KineticData>                    — Time-series for kinetic reads
  //       <TimeInterval>                 — seconds between measurements
  //       <Cycle>                        — per-well per-cycle data
  //
  // Measurement types:
  //   - Absorbance (OD600, A260/A280, Bradford, BCA, MTT/MTS)
  //   - Fluorescence Intensity (GFP: Ex485/Em520, mCherry: Ex587/Em610)
  //   - Fluorescence Polarization (Ex485/Em520)
  //   - Luminescence (RLU — ATP assays, gene reporter)
  //   - AlphaScreen / AlphaLISA (Ex680 → Em615)
  //   - Time-Resolved Fluorescence (TRF / TR-FRET: Eu, Tb)
  //   - Kinetic mode: multiple cycles over time
  //   - Spectral scan: absorption/emission spectra
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse BMG LABTECH XML export.
   * @param {string} xmlString — Raw XML content from MARS export
   * @returns {Object} Parsed plate data
   */
  function parseBMGXml(xmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlString, 'text/xml');

    const parseError = doc.querySelector('parsererror');
    if (parseError) throw new Error(`XML parse error: ${parseError.textContent.slice(0, 200)}`);

    const result = {
      instrument: 'BMG LABTECH',
      software: 'MARS',
      testName: '',
      date: '',
      user: '',
      plateFormat: 96,
      measurementMode: '',
      wavelengths: [],
      wells: {},          // { A1: { raw: [], calc: [], kinetic: [] } }
      kineticInterval: 0, // seconds
      numCycles: 0,
      metadata: {},
    };

    // Test run settings
    const settings = doc.querySelector('TestrunsettingsGene, Testrun > TestrunSettings, Testrun');
    if (settings) {
      result.testName = _xmlText(settings, 'TestName, Name, TestrunName') || '';
      result.date = _xmlText(settings, 'Date, DateTime, TestDate') || '';
      result.user = _xmlText(settings, 'User, Operator, UserName') || '';
    }

    // Plate format
    const format = doc.querySelector('PlateFormat, Plate > Format, PlateType');
    if (format) {
      const txt = format.textContent.trim();
      if (txt.includes('384')) result.plateFormat = 384;
      else if (txt.includes('1536')) result.plateFormat = 1536;
      else result.plateFormat = 96;
    }

    // Measurement info
    const measInfo = doc.querySelector('MeasInfo, MeasurementInfo, ReadMode');
    if (measInfo) {
      result.measurementMode = _xmlText(measInfo, 'Mode, ReadMode, MeasurementType') ||
                               measInfo.getAttribute('Mode') || '';
    }

    // Wavelengths
    const wavelengths = doc.querySelectorAll('Wavelength, WavelengthSetting, Filter');
    wavelengths.forEach(wl => {
      const ex = wl.getAttribute('Ex') || wl.getAttribute('Excitation') || '';
      const em = wl.getAttribute('Em') || wl.getAttribute('Emission') || '';
      const abs = wl.getAttribute('Abs') || wl.getAttribute('Absorbance') || '';
      result.wavelengths.push({
        excitation: ex ? parseInt(ex) : null,
        emission: em ? parseInt(em) : null,
        absorbance: abs ? parseInt(abs) : null,
      });
    });

    // Well data
    const wells = doc.querySelectorAll('Well');
    wells.forEach(wellEl => {
      const row = wellEl.getAttribute('Row') || wellEl.getAttribute('row') || '';
      const col = wellEl.getAttribute('Col') || wellEl.getAttribute('col') || '';
      const name = wellEl.getAttribute('Name') || wellEl.getAttribute('name') || `${row}${col}`;
      const wellId = _normalizeWellId(name, row, col);

      const raw = [];
      const calc = [];
      const kinetic = [];

      // Raw data
      wellEl.querySelectorAll('RawData, Raw, RawValue').forEach(rd => {
        raw.push(parseFloat(rd.textContent) || 0);
      });

      // Calculated data
      wellEl.querySelectorAll('CalcData, Calc, CalculatedValue, Result').forEach(cd => {
        calc.push(parseFloat(cd.textContent) || 0);
      });

      // Kinetic cycles
      wellEl.querySelectorAll('Cycle, KineticCycle, TimePoint').forEach((cy, idx) => {
        kinetic.push({
          cycle: idx + 1,
          value: parseFloat(cy.textContent || cy.getAttribute('Value') || '0'),
          time: parseFloat(cy.getAttribute('Time') || cy.getAttribute('t') || '0'),
        });
      });

      // Alternative: single value wells
      if (raw.length === 0 && calc.length === 0 && kinetic.length === 0) {
        const val = parseFloat(wellEl.textContent.trim());
        if (!isNaN(val)) raw.push(val);
      }

      result.wells[wellId] = { raw, calc, kinetic };
    });

    // Kinetic settings
    const kInterval = doc.querySelector('TimeInterval, KineticInterval, Interval');
    if (kInterval) {
      result.kineticInterval = parseFloat(kInterval.textContent) || 0;
    }

    // Count cycles
    const firstWell = Object.values(result.wells)[0];
    if (firstWell) {
      result.numCycles = Math.max(firstWell.raw.length, firstWell.kinetic.length, 1);
    }

    // Additional metadata
    const gain = doc.querySelector('Gain, GainValue');
    if (gain) result.metadata.gain = parseInt(gain.textContent) || 0;

    const flashes = doc.querySelector('Flashes, NumberOfFlashes');
    if (flashes) result.metadata.flashes = parseInt(flashes.textContent) || 0;

    const focusHeight = doc.querySelector('FocusHeight, FocalHeight, ZPosition');
    if (focusHeight) result.metadata.focusHeight = parseFloat(focusHeight.textContent) || 0;

    const temp = doc.querySelector('Temperature, Temp');
    if (temp) result.metadata.temperature = parseFloat(temp.textContent) || 0;

    _log(`BMG XML: ${result.testName || 'sin nombre'} — ${Object.keys(result.wells).length} pozos, modo: ${result.measurementMode}`, 'success');
    return result;
  }

  /**
   * Generate BMG LABTECH XML protocol file.
   * Creates a MARS-compatible protocol for CLARIOstar/FLUOstar/PHERAstar.
   */
  function generateBMGProtocol(config) {
    const c = config || {};
    const name = c.name || 'SynBio Protocol';
    const mode = c.mode || 'Fluorescence Intensity';
    const plateFormat = c.plateFormat || 96;
    const exWl = c.excitation || 485;
    const emWl = c.emission || 520;
    const gain = c.gain || 1000;
    const flashes = c.flashes || 20;
    const focusHeight = c.focusHeight || 4.2;
    const temperature = c.temperature || 37;
    const kinetic = c.kinetic || false;
    const cycles = c.cycles || 1;
    const interval = c.interval || 60;
    const shaking = c.shaking || 'None';
    const shakeDuration = c.shakeDuration || 5;
    const date = new Date().toISOString();

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- BMG LABTECH Protocol — Generated by SynBio Studio -->
<!-- Compatible with MARS Data Analysis Software -->
<Testrun>
  <TestrunsettingsGene>
    <TestName>${_escXml(name)}</TestName>
    <Date>${date}</Date>
    <User>SynBio Studio</User>
    <Instrument>CLARIOstar Plus</Instrument>
    <Software>MARS 3.42</Software>
  </TestrunsettingsGene>

  <PlateFormat>${plateFormat}</PlateFormat>

  <MeasInfo Mode="${_escXml(mode)}">
    <ReadType>${kinetic ? 'Kinetic' : 'Endpoint'}</ReadType>
    <Wavelength Ex="${exWl}" Em="${emWl}"/>
    <Gain>${gain}</Gain>
    <NumberOfFlashes>${flashes}</NumberOfFlashes>
    <FocalHeight>${focusHeight}</FocalHeight>
    <SettlingTime>0.1</SettlingTime>
    <ReadDirection>Horizontal</ReadDirection>
    <ReadSpeed>Normal</ReadSpeed>
  </MeasInfo>

  <Incubation>
    <Temperature>${temperature}</Temperature>
    <TemperatureUnit>Celsius</TemperatureUnit>
  </Incubation>
`;

    if (shaking !== 'None') {
      xml += `
  <Shaking>
    <Mode>${_escXml(shaking)}</Mode>
    <Duration>${shakeDuration}</Duration>
    <DurationUnit>seconds</DurationUnit>
    <Frequency>500</Frequency>
    <FrequencyUnit>rpm</FrequencyUnit>
  </Shaking>
`;
    }

    if (kinetic) {
      xml += `
  <KineticSettings>
    <NumberOfCycles>${cycles}</NumberOfCycles>
    <CycleTime>${interval}</CycleTime>
    <CycleTimeUnit>seconds</CycleTimeUnit>
    <TotalTime>${cycles * interval}</TotalTime>
    <TotalTimeUnit>seconds</TotalTimeUnit>
  </KineticSettings>
`;
    }

    // Well definitions with sample map
    xml += `
  <WellMap>
`;
    const rows = 'ABCDEFGHIJKLMNOP'.slice(0, plateFormat === 384 ? 16 : 8);
    const cols = plateFormat === 384 ? 24 : 12;
    for (const row of rows) {
      for (let c = 1; c <= cols; c++) {
        const wellName = `${row}${c}`;
        const sampleType = _defaultSampleType(row, c, cols);
        xml += `    <Well Row="${row}" Col="${c}" Name="${wellName}" SampleType="${sampleType}"/>\n`;
      }
    }
    xml += `  </WellMap>

  <ReadingOrder>
    <Order>Row-wise</Order>
    <Start>A1</Start>
  </ReadingOrder>
</Testrun>`;

    return xml;
  }

  function _defaultSampleType(row, col, maxCols) {
    if (col === 1 && row <= 'B') return 'Blank';
    if (col === maxCols) return 'Standard';
    return 'Unknown';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — TECAN MAGELLAN CSV IMPORTER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // TECAN instruments: Infinite M200 Pro, Infinite M1000 Pro, Spark 10M/20M
  // Software: Magellan (Infinite series) / SparkControl (Spark)
  //
  // CSV export format (Magellan):
  //   Lines 1-N: Header metadata (Application, Date, Time, Plate, Mode, etc.)
  //   "Date:", "2024-01-15"
  //   "Time:", "14:32:00"
  //   "Plate:", "Greiner 96 Flat Bottom"
  //   "Mode:", "Absorbance"
  //   "Wavelength:", "600 nm"
  //   Blank line
  //   <Plate data grid>:
  //     ,1,2,3,...,12
  //     A,0.123,0.456,...
  //     B,0.234,0.567,...
  //     ...
  //     H,...
  //   Blank line
  //   (optionally more reads for kinetic data)
  //
  // SparkControl export is similar but may include:
  //   "Label:", "OD600"
  //   "Temperature [°C]:", "37.0"
  //   And multiple time-stamped plate grids for kinetic data.
  //
  // Also supports: semicolon-delimited, tab-delimited variants
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse TECAN Magellan CSV/TSV export.
   * @param {string} csvText — Raw CSV content
   * @returns {Object} Parsed plate data
   */
  function parseTecanCSV(csvText) {
    const result = {
      instrument: 'TECAN',
      software: 'Magellan',
      label: '',
      date: '',
      time: '',
      plateType: '',
      mode: '',
      wavelength: '',
      temperature: null,
      reads: [],       // Array of plate reads (each is a time point for kinetic)
      wells: {},       // Aggregated: { A1: { values: [read1, read2, ...] } }
      metadata: {},
    };

    // Auto-detect delimiter
    const delim = _detectDelimiter(csvText);
    const lines = csvText.split(/\r?\n/);

    let i = 0;
    let readIndex = 0;

    while (i < lines.length) {
      const line = lines[i].trim();

      // Parse header metadata
      if (_isMetadataLine(line, delim)) {
        const [key, val] = _parseMetadataLine(line, delim);
        const kl = key.toLowerCase();
        if (kl.includes('date')) result.date = val;
        else if (kl.includes('time') && !kl.includes('cycle')) result.time = val;
        else if (kl.includes('plate')) result.plateType = val;
        else if (kl.includes('mode')) result.mode = val;
        else if (kl.includes('wavelength') || kl.includes('lambda')) result.wavelength = val;
        else if (kl.includes('label')) result.label = val;
        else if (kl.includes('temperature') || kl.includes('temp')) result.temperature = parseFloat(val) || null;
        else result.metadata[key] = val;
        i++;
        continue;
      }

      // Check for plate grid (starts with empty cell + column numbers: ,1,2,3,...)
      if (_isPlateGridHeader(line, delim)) {
        const colHeaders = line.split(delim).slice(1).map(c => c.trim().replace(/"/g, ''));
        i++;

        const grid = {};
        const rows = [];

        while (i < lines.length) {
          const rline = lines[i].trim();
          if (!rline || _isMetadataLine(rline, delim) || _isPlateGridHeader(rline, delim)) break;

          const cells = rline.split(delim);
          const rowLetter = cells[0].trim().replace(/"/g, '');

          if (/^[A-P]$/i.test(rowLetter)) {
            rows.push(rowLetter.toUpperCase());
            for (let j = 1; j < cells.length && j <= colHeaders.length; j++) {
              const wellId = `${rowLetter.toUpperCase()}${colHeaders[j - 1]}`;
              const val = _parseNumericValue(cells[j]);
              grid[wellId] = val;

              // Aggregate into wells
              if (!result.wells[wellId]) result.wells[wellId] = { values: [] };
              result.wells[wellId].values.push(val);
            }
          }
          i++;
        }

        result.reads.push({
          index: readIndex++,
          data: grid,
          rows: rows.length,
          cols: colHeaders.length,
        });

        continue;
      }

      i++;
    }

    const numWells = Object.keys(result.wells).length;
    _log(`TECAN CSV: ${result.label || result.mode || 'data'} — ${numWells} pozos, ${result.reads.length} lectura(s)`, 'success');
    return result;
  }

  function _detectDelimiter(text) {
    const firstLines = text.split(/\r?\n/).slice(0, 20).join('\n');
    const tabs = (firstLines.match(/\t/g) || []).length;
    const semis = (firstLines.match(/;/g) || []).length;
    const commas = (firstLines.match(/,/g) || []).length;
    if (tabs > commas && tabs > semis) return '\t';
    if (semis > commas) return ';';
    return ',';
  }

  function _isMetadataLine(line, delim) {
    if (!line) return false;
    const parts = line.split(delim);
    const key = parts[0].replace(/"/g, '').trim();
    return key.endsWith(':') && parts.length <= 3;
  }

  function _parseMetadataLine(line, delim) {
    const parts = line.split(delim);
    const key = parts[0].replace(/"/g, '').replace(/:$/, '').trim();
    const val = (parts[1] || '').replace(/"/g, '').trim();
    return [key, val];
  }

  function _isPlateGridHeader(line, delim) {
    const parts = line.split(delim).map(p => p.trim().replace(/"/g, ''));
    // First cell empty or "<>", rest are numbers 1-24
    if (parts.length < 3) return false;
    const firstEmpty = parts[0] === '' || parts[0] === '<>';
    const numberedCols = parts.slice(1).every(p => /^\d{1,2}$/.test(p));
    return firstEmpty && numberedCols;
  }

  function _parseNumericValue(str) {
    if (!str) return null;
    const clean = str.replace(/"/g, '').trim();
    if (clean === '' || clean === 'OVER' || clean === '****' || clean === 'NaN') return null;
    const num = parseFloat(clean.replace(',', '.'));
    return isNaN(num) ? null : num;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — APPLIED BIOSYSTEMS .EDS qPCR PARSER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // .eds files are SQLite3 databases exported from:
  //   - QuantStudio 3, 5, 6 Flex, 7 Flex, 12K Flex
  //   - StepOne, StepOnePlus
  //   - ViiA 7
  //
  // Since we're in a browser/Electron context, we parse the exported CSV/TXT
  // that QuantStudio Design & Analysis Software produces:
  //
  // "Amplification Data" export (tab-delimited):
  //   Well	Well Position	Cycle	Target Name	Rn	Delta Rn
  //   1     A1            1     GFP           0.234  0.001
  //   1     A1            2     GFP           0.235  0.002
  //   ...   ...           40    ...           ...    ...
  //
  // "Results" export:
  //   Well	Well Position	Sample Name	Target Name	Task	Reporter	Quencher	CT	Ct Mean	Ct SD	...
  //   1     A1            Sample_1    GFP         UNKNOWN FAM       NFQ-MGB   22.34 ...
  //
  // "Melt Curve" export:
  //   Well	Well Position	Temperature	Fluorescence	Derivative
  //   1     A1            60.0        12345.6         0.0
  //
  // For actual .eds (SQLite) files in Electron, we use sql.js:
  //   Tables: SampleSetup, AmplificationData, MeltCurveRawData,
  //           ResultsTable, MultiplexData, StandardCurveResult
  //
  // qPCR Analysis:
  //   - Ct (Cycle threshold): cycle where ΔRn crosses threshold
  //   - Baseline correction: cycles 3-15 (configurable)
  //   - Threshold: auto (10× SD of baseline) or manual
  //   - ΔCt = Ct(target) - Ct(reference)
  //   - ΔΔCt = ΔCt(sample) - ΔCt(calibrator)
  //   - Fold change = 2^(-ΔΔCt)
  //   - Amplification efficiency: E = 10^(-1/slope) - 1 (from standard curve)
  //   - R² from standard curve linear regression
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse QuantStudio/StepOne amplification data export (tab-delimited text).
   * @param {string} text — Raw text content
   * @returns {Object} Parsed qPCR data
   */
  function parseEDSAmplification(text) {
    const result = {
      instrument: 'Applied Biosystems',
      type: 'Amplification Data',
      wells: {},           // { A1: { target, sample, cycles: [{cycle, rn, deltaRn}] } }
      targets: new Set(),
      samples: new Set(),
      numCycles: 0,
      metadata: {},
    };

    const lines = text.split(/\r?\n/);
    let headerIdx = -1;
    let headers = [];

    // Find header line
    for (let i = 0; i < Math.min(lines.length, 30); i++) {
      const line = lines[i].trim();
      // Metadata lines before the table
      if (line.startsWith('*') || line.startsWith('#') || line.startsWith('[')) {
        const match = line.match(/\[(.+?)\]\s*=?\s*(.*)/);
        if (match) result.metadata[match[1]] = match[2].trim();
        continue;
      }
      if (/well\s*(position)?/i.test(line) && /cycle/i.test(line)) {
        headerIdx = i;
        headers = _splitTSVLine(line);
        break;
      }
    }

    if (headerIdx < 0) {
      // Try CSV format
      for (let i = 0; i < Math.min(lines.length, 30); i++) {
        if (/well/i.test(lines[i]) && /cycle/i.test(lines[i])) {
          headerIdx = i;
          headers = lines[i].split(',').map(h => h.trim().replace(/"/g, ''));
          break;
        }
      }
    }

    if (headerIdx < 0) throw new Error('No se encontró cabecera de amplificación (Well, Cycle, Rn)');

    // Map column indices
    const colMap = {};
    headers.forEach((h, idx) => {
      const hl = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (hl === 'well' && !hl.includes('position')) colMap.well = idx;
      else if (hl === 'wellposition' || hl === 'wellpos') colMap.wellPos = idx;
      else if (hl === 'cycle') colMap.cycle = idx;
      else if (hl.includes('targetname') || hl === 'target') colMap.target = idx;
      else if (hl.includes('samplename') || hl === 'sample') colMap.sample = idx;
      else if (hl === 'rn') colMap.rn = idx;
      else if (hl === 'deltarn' || hl === 'ΔRn' || hl.includes('deltarn')) colMap.deltaRn = idx;
    });

    // Parse data rows
    const delim = lines[headerIdx + 1]?.includes('\t') ? '\t' : ',';
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = delim === '\t' ? _splitTSVLine(line) : line.split(',').map(f => f.trim().replace(/"/g, ''));

      const wellPos = fields[colMap.wellPos] || fields[colMap.well] || '';
      const wellId = _normalizeWellIdFromPos(wellPos);
      if (!wellId) continue;

      const cycle = parseInt(fields[colMap.cycle]) || 0;
      const target = fields[colMap.target] || 'Target';
      const sample = fields[colMap.sample] || '';
      const rn = parseFloat(fields[colMap.rn]) || 0;
      const deltaRn = parseFloat(fields[colMap.deltaRn]) || 0;

      const key = `${wellId}_${target}`;
      if (!result.wells[key]) {
        result.wells[key] = { wellId, target, sample, cycles: [] };
      }
      result.wells[key].cycles.push({ cycle, rn, deltaRn });

      result.targets.add(target);
      if (sample) result.samples.add(sample);
      if (cycle > result.numCycles) result.numCycles = cycle;
    }

    result.targets = [...result.targets];
    result.samples = [...result.samples];

    _log(`qPCR Amplification: ${Object.keys(result.wells).length} wells×targets, ${result.numCycles} ciclos, targets: ${result.targets.join(', ')}`, 'success');
    return result;
  }

  /**
   * Parse QuantStudio/StepOne results export.
   */
  function parseEDSResults(text) {
    const result = {
      instrument: 'Applied Biosystems',
      type: 'Results',
      wells: {},
      targets: new Set(),
      samples: new Set(),
      metadata: {},
    };

    const lines = text.split(/\r?\n/);
    let headerIdx = -1;
    let headers = [];

    for (let i = 0; i < Math.min(lines.length, 30); i++) {
      const line = lines[i].trim();
      if (line.startsWith('*') || line.startsWith('#') || line.startsWith('[')) {
        const match = line.match(/\[(.+?)\]\s*=?\s*(.*)/);
        if (match) result.metadata[match[1]] = match[2].trim();
        continue;
      }
      if (/well/i.test(line) && (/\bC[Tt]\b/i.test(line) || /threshold/i.test(line))) {
        headerIdx = i;
        headers = _splitTSVLine(line);
        break;
      }
    }

    if (headerIdx < 0) throw new Error('No se encontró cabecera de resultados (Well, CT)');

    const colMap = {};
    headers.forEach((h, idx) => {
      const hl = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (hl === 'well' && !hl.includes('position')) colMap.well = idx;
      else if (hl.includes('wellpos')) colMap.wellPos = idx;
      else if (hl.includes('samplename') || hl === 'sample') colMap.sample = idx;
      else if (hl.includes('targetname') || hl === 'target') colMap.target = idx;
      else if (hl === 'task') colMap.task = idx;
      else if (hl === 'reporter') colMap.reporter = idx;
      else if (hl === 'quencher') colMap.quencher = idx;
      else if (hl === 'ct' || hl === 'cq') colMap.ct = idx;
      else if (hl.includes('ctmean')) colMap.ctMean = idx;
      else if (hl.includes('ctsd')) colMap.ctSD = idx;
      else if (hl.includes('quantity') && !hl.includes('mean')) colMap.quantity = idx;
      else if (hl.includes('quantitymean')) colMap.quantityMean = idx;
      else if (hl.includes('automatic')) colMap.autoBaseline = idx;
    });

    const delim = lines[headerIdx + 1]?.includes('\t') ? '\t' : ',';
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = delim === '\t' ? _splitTSVLine(line) : line.split(',').map(f => f.trim().replace(/"/g, ''));

      const wellPos = fields[colMap.wellPos] || fields[colMap.well] || '';
      const wellId = _normalizeWellIdFromPos(wellPos);
      if (!wellId) continue;

      const target = fields[colMap.target] || 'Target';
      const sample = fields[colMap.sample] || '';
      const task = fields[colMap.task] || 'UNKNOWN';
      const reporter = fields[colMap.reporter] || 'FAM';
      const quencher = fields[colMap.quencher] || 'NFQ-MGB';
      const ctRaw = fields[colMap.ct] || '';
      const ct = ctRaw.toLowerCase() === 'undetermined' ? null : parseFloat(ctRaw) || null;
      const ctMean = parseFloat(fields[colMap.ctMean]) || null;
      const ctSD = parseFloat(fields[colMap.ctSD]) || null;

      const key = `${wellId}_${target}`;
      result.wells[key] = {
        wellId, target, sample, task, reporter, quencher,
        ct, ctMean, ctSD,
        quantity: parseFloat(fields[colMap.quantity]) || null,
      };

      result.targets.add(target);
      if (sample) result.samples.add(sample);
    }

    result.targets = [...result.targets];
    result.samples = [...result.samples];

    _log(`qPCR Results: ${Object.keys(result.wells).length} resultados, targets: ${result.targets.join(', ')}`, 'success');
    return result;
  }

  /**
   * Parse melt curve data export.
   */
  function parseMeltCurve(text) {
    const result = { wells: {}, metadata: {} };
    const lines = text.split(/\r?\n/);
    let headerIdx = -1;
    let headers = [];

    for (let i = 0; i < Math.min(lines.length, 30); i++) {
      if (/well/i.test(lines[i]) && /temperature/i.test(lines[i])) {
        headerIdx = i;
        headers = _splitTSVLine(lines[i]);
        break;
      }
    }

    if (headerIdx < 0) return result;

    const colMap = {};
    headers.forEach((h, idx) => {
      const hl = h.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (hl.includes('wellpos')) colMap.wellPos = idx;
      else if (hl === 'well') colMap.well = idx;
      else if (hl.includes('temperature') || hl === 'temp') colMap.temp = idx;
      else if (hl.includes('fluorescence') || hl === 'rn') colMap.fluor = idx;
      else if (hl.includes('derivative') || hl.includes('drn')) colMap.deriv = idx;
    });

    const delim = lines[headerIdx + 1]?.includes('\t') ? '\t' : ',';
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const fields = delim === '\t' ? _splitTSVLine(line) : line.split(',').map(f => f.trim().replace(/"/g, ''));

      const wellPos = fields[colMap.wellPos] || fields[colMap.well] || '';
      const wellId = _normalizeWellIdFromPos(wellPos);
      if (!wellId) continue;

      if (!result.wells[wellId]) result.wells[wellId] = { points: [] };
      result.wells[wellId].points.push({
        temperature: parseFloat(fields[colMap.temp]) || 0,
        fluorescence: parseFloat(fields[colMap.fluor]) || 0,
        derivative: parseFloat(fields[colMap.deriv]) || 0,
      });
    }

    return result;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — PLATE HEATMAP SVG RENDERER
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Render a plate heatmap as SVG.
   * @param {Object} wellData — { A1: value, A2: value, ... }
   * @param {Object} opts — { plateFormat, title, colormap, unit }
   */
  function renderPlateHeatmap(wellData, opts = {}) {
    const format = opts.plateFormat || 96;
    const rows = format === 384 ? 16 : 8;
    const cols = format === 384 ? 24 : 12;
    const rowLabels = 'ABCDEFGHIJKLMNOP'.slice(0, rows);

    const wellR = format === 384 ? 6 : 14;
    const wellPad = format === 384 ? 2 : 4;
    const cellSize = wellR * 2 + wellPad;
    const marginL = 25;
    const marginT = 35;
    const width = marginL + cols * cellSize + 50;
    const height = marginT + rows * cellSize + 20;

    // Calculate min/max for color mapping
    const values = Object.values(wellData).filter(v => v != null && typeof v === 'number');
    const vmin = opts.min != null ? opts.min : Math.min(...values);
    const vmax = opts.max != null ? opts.max : Math.max(...values);
    const vrange = vmax - vmin || 1;

    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" class="pr-plate-svg">`;
    svg += `<rect width="${width}" height="${height}" fill="#0d1117" rx="6"/>`;

    // Title
    const title = opts.title || 'Plate Heatmap';
    svg += `<text x="${width / 2}" y="14" text-anchor="middle" fill="#e6edf3" font-size="10" font-weight="600" font-family="'Segoe UI',sans-serif">${_escXml(title)}</text>`;
    svg += `<text x="${width / 2}" y="24" text-anchor="middle" fill="#6e7681" font-size="8" font-family="'Segoe UI',sans-serif">Range: ${vmin.toFixed(2)} — ${vmax.toFixed(2)} ${opts.unit || ''}</text>`;

    // Column headers
    for (let c = 0; c < cols; c++) {
      svg += `<text x="${marginL + c * cellSize + wellR}" y="${marginT - 4}" text-anchor="middle" fill="#6e7681" font-size="8" font-family="'Segoe UI',sans-serif">${c + 1}</text>`;
    }

    // Row labels and wells
    for (let r = 0; r < rows; r++) {
      const rl = rowLabels[r];
      svg += `<text x="${marginL - 8}" y="${marginT + r * cellSize + wellR + 3}" text-anchor="middle" fill="#6e7681" font-size="9" font-family="'Segoe UI',sans-serif">${rl}</text>`;

      for (let c = 0; c < cols; c++) {
        const wellId = `${rl}${c + 1}`;
        const val = wellData[wellId];
        const cx = marginL + c * cellSize + wellR;
        const cy = marginT + r * cellSize + wellR;

        let color = '#161b22';
        if (val != null && typeof val === 'number') {
          const norm = Math.max(0, Math.min(1, (val - vmin) / vrange));
          color = _heatColor(norm, opts.colormap || 'viridis');
        }

        svg += `<circle cx="${cx}" cy="${cy}" r="${wellR}" fill="${color}" stroke="#30363d" stroke-width="0.5">`;
        svg += `<title>${wellId}: ${val != null ? val.toFixed(3) : 'N/A'} ${opts.unit || ''}</title>`;
        svg += `</circle>`;
      }
    }

    // Color bar
    const barX = width - 35;
    const barH = rows * cellSize;
    for (let i = 0; i < barH; i++) {
      const norm = 1 - i / barH;
      const c = _heatColor(norm, opts.colormap || 'viridis');
      svg += `<rect x="${barX}" y="${marginT + i}" width="10" height="1" fill="${c}"/>`;
    }
    svg += `<text x="${barX + 14}" y="${marginT + 6}" fill="#6e7681" font-size="7" font-family="'Segoe UI',sans-serif">${vmax.toFixed(1)}</text>`;
    svg += `<text x="${barX + 14}" y="${marginT + barH}" fill="#6e7681" font-size="7" font-family="'Segoe UI',sans-serif">${vmin.toFixed(1)}</text>`;

    svg += '</svg>';
    return svg;
  }

  /** Color maps */
  function _heatColor(norm, map) {
    if (map === 'hot') {
      // Black → Red → Yellow → White
      const r = Math.min(255, Math.round(norm * 3 * 255));
      const g = Math.min(255, Math.round(Math.max(0, norm - 0.33) * 3 * 255));
      const b = Math.min(255, Math.round(Math.max(0, norm - 0.66) * 3 * 255));
      return `rgb(${r},${g},${b})`;
    }
    if (map === 'cool') {
      // Blue → Cyan → Green
      const r = Math.round(Math.max(0, (norm - 0.5) * 2) * 128);
      const g = Math.round(norm * 255);
      const b = Math.round((1 - norm) * 255);
      return `rgb(${r},${g},${b})`;
    }
    if (map === 'rdylgn') {
      // Red → Yellow → Green
      const r = norm < 0.5 ? 255 : Math.round(255 * (1 - (norm - 0.5) * 2));
      const g = norm < 0.5 ? Math.round(255 * norm * 2) : 255;
      const b = 50;
      return `rgb(${r},${g},${b})`;
    }
    // Default: viridis-like (Dark purple → Blue → Teal → Green → Yellow)
    const r = Math.round(68 + norm * 187);
    const g = Math.round(1 + norm * 208 + (norm > 0.7 ? (norm - 0.7) * 150 : 0));
    const b = Math.round(84 + (norm < 0.5 ? norm * 170 : (1 - norm) * 170));
    return `rgb(${Math.min(255, r)},${Math.min(255, g)},${Math.min(255, b)})`;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — KINETIC & ENDPOINT CHARTING (Canvas 2D)
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Render a chart on a canvas element.
   * @param {HTMLCanvasElement} canvas
   * @param {Object} chartData — { series: [{label, data: [{x, y}], color}], xLabel, yLabel, title }
   */
  function renderChart(canvas, chartData) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const pad = { top: 30, right: 20, bottom: 40, left: 55 };

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const series = chartData.series || [];
    if (series.length === 0) return;

    // Compute bounds
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const s of series) {
      for (const pt of (s.data || [])) {
        if (pt.x < xmin) xmin = pt.x;
        if (pt.x > xmax) xmax = pt.x;
        if (pt.y < ymin) ymin = pt.y;
        if (pt.y > ymax) ymax = pt.y;
      }
    }
    if (xmin === xmax) xmax = xmin + 1;
    if (ymin === ymax) ymax = ymin + 1;
    // Padding on Y
    const ypad = (ymax - ymin) * 0.05;
    ymin -= ypad;
    ymax += ypad;

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    function toX(val) { return pad.left + (val - xmin) / (xmax - xmin) * plotW; }
    function toY(val) { return pad.top + plotH - (val - ymin) / (ymax - ymin) * plotH; }

    // Grid
    ctx.strokeStyle = '#21262d';
    ctx.lineWidth = 0.5;
    const yTicks = _niceScale(ymin, ymax, 6);
    const xTicks = _niceScale(xmin, xmax, 8);

    ctx.font = '9px "Segoe UI", sans-serif';
    ctx.fillStyle = '#6e7681';
    ctx.textAlign = 'right';

    for (const yt of yTicks) {
      const py = toY(yt);
      ctx.beginPath(); ctx.moveTo(pad.left, py); ctx.lineTo(W - pad.right, py); ctx.stroke();
      ctx.fillText(yt.toFixed(yt < 1 ? 3 : 1), pad.left - 4, py + 3);
    }

    ctx.textAlign = 'center';
    for (const xt of xTicks) {
      const px = toX(xt);
      ctx.beginPath(); ctx.moveTo(px, pad.top); ctx.lineTo(px, pad.top + plotH); ctx.stroke();
      ctx.fillText(xt.toFixed(xt < 10 ? 1 : 0), px, pad.top + plotH + 14);
    }

    // Axes
    ctx.strokeStyle = '#484f58';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, pad.top); ctx.lineTo(pad.left, pad.top + plotH); ctx.lineTo(W - pad.right, pad.top + plotH); ctx.stroke();

    // Series
    const colors = ['#58a6ff', '#3fb950', '#f0883e', '#bc8cff', '#f85149', '#d29922', '#79c0ff', '#56d364', '#db6d28', '#d2a8ff'];

    for (let si = 0; si < series.length; si++) {
      const s = series[si];
      const data = s.data || [];
      if (data.length === 0) continue;

      const color = s.color || colors[si % colors.length];
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(toX(data[0].x), toY(data[0].y));
      for (let i = 1; i < data.length; i++) {
        ctx.lineTo(toX(data[i].x), toY(data[i].y));
      }
      ctx.stroke();

      // Points for small datasets
      if (data.length <= 50) {
        ctx.fillStyle = color;
        for (const pt of data) {
          ctx.beginPath();
          ctx.arc(toX(pt.x), toY(pt.y), 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Title
    ctx.fillStyle = '#e6edf3';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(chartData.title || '', W / 2, 14);

    // Axis labels
    ctx.fillStyle = '#8b949e';
    ctx.font = '9px "Segoe UI", sans-serif';
    ctx.fillText(chartData.xLabel || '', W / 2, H - 4);

    ctx.save();
    ctx.translate(12, pad.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(chartData.yLabel || '', 0, 0);
    ctx.restore();

    // Legend (small)
    if (series.length > 1 && series.length <= 12) {
      const lx = pad.left + 10;
      let ly = pad.top + 10;
      ctx.font = '8px "Segoe UI", sans-serif';
      for (let si = 0; si < series.length; si++) {
        const s = series[si];
        const color = s.color || colors[si % colors.length];
        ctx.fillStyle = color;
        ctx.fillRect(lx, ly - 5, 8, 2);
        ctx.fillStyle = '#8b949e';
        ctx.textAlign = 'left';
        ctx.fillText(s.label || `S${si + 1}`, lx + 12, ly);
        ly += 10;
        if (ly > pad.top + plotH - 10) break;
      }
    }
  }

  function _niceScale(min, max, targetTicks) {
    const range = max - min;
    const rough = range / targetTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / mag;
    const step = norm < 1.5 ? 1 * mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;

    const ticks = [];
    const start = Math.ceil(min / step) * step;
    for (let v = start; v <= max + step * 0.001; v += step) {
      ticks.push(parseFloat(v.toPrecision(10)));
    }
    return ticks;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — qPCR AMPLIFICATION CURVE ANALYZER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Analysis algorithms:
  //   - Ct determination: intersection of ΔRn with threshold line
  //   - Baseline subtraction: average of cycles 3-15 (configurable window)
  //   - Auto-threshold: mean + 10× SD of baseline region
  //   - ΔCt method: ΔCt = Ct(target) - Ct(endogenous control)
  //   - ΔΔCt / Livak method: ΔΔCt = ΔCt(sample) - ΔCt(calibrator)
  //   - Fold change: 2^(-ΔΔCt) (assumes 100% efficiency)
  //   - Pfaffl method: ratio = (E_target)^(ΔCt_target) / (E_ref)^(ΔCt_ref)
  //   - Standard curve: E = 10^(-1/slope) - 1, R²
  //   - Melt curve: Tm from -dF/dT peak
  //
  // Reference: Livak & Schmittgen (2001) Methods 25:402-408
  //            Pfaffl (2001) Nucleic Acids Res 29:e45
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Calculate Ct values from amplification data.
   * @param {Object} ampData — from parseEDSAmplification
   * @param {Object} opts — { baselineStart, baselineEnd, threshold, autoThreshold }
   */
  function calculateCt(ampData, opts = {}) {
    const baseStart = opts.baselineStart || 3;
    const baseEnd = opts.baselineEnd || 15;
    const autoThreshold = opts.autoThreshold !== false;

    const results = {};

    for (const [key, wellData] of Object.entries(ampData.wells)) {
      const cycles = wellData.cycles.sort((a, b) => a.cycle - b.cycle);
      if (cycles.length === 0) continue;

      // Use ΔRn if available, otherwise Rn
      const usesDeltaRn = cycles.some(c => c.deltaRn !== 0);
      const values = cycles.map(c => usesDeltaRn ? c.deltaRn : c.rn);

      // Baseline correction
      const baseline = [];
      for (const c of cycles) {
        if (c.cycle >= baseStart && c.cycle <= baseEnd) {
          baseline.push(usesDeltaRn ? c.deltaRn : c.rn);
        }
      }

      const blMean = baseline.length > 0 ? baseline.reduce((a, b) => a + b, 0) / baseline.length : 0;
      const blSD = baseline.length > 1 ? Math.sqrt(
        baseline.reduce((sum, v) => sum + (v - blMean) ** 2, 0) / (baseline.length - 1)
      ) : 0;

      // Corrected values
      const corrected = values.map(v => v - blMean);

      // Threshold
      let threshold = opts.threshold;
      if (autoThreshold || !threshold) {
        threshold = blSD * 10;
        if (threshold < 0.01) threshold = 0.2; // fallback for very low SD
      }

      // Find Ct: interpolation where corrected crosses threshold
      let ct = null;
      for (let i = 1; i < corrected.length; i++) {
        if (corrected[i - 1] < threshold && corrected[i] >= threshold) {
          // Linear interpolation
          const frac = (threshold - corrected[i - 1]) / (corrected[i] - corrected[i - 1]);
          ct = cycles[i - 1].cycle + frac;
          break;
        }
      }

      results[key] = {
        wellId: wellData.wellId,
        target: wellData.target,
        sample: wellData.sample,
        ct: ct ? parseFloat(ct.toFixed(2)) : null,
        threshold,
        baselineMean: blMean,
        baselineSD: blSD,
        correctedValues: corrected,
        maxDeltaRn: Math.max(...corrected),
      };
    }

    return results;
  }

  /**
   * ΔΔCt analysis (Livak method).
   * Reference: Livak & Schmittgen (2001) Methods 25:402-408
   *
   * @param {Object} ctResults — from calculateCt
   * @param {string} referenceGene — endogenous control target name (e.g. 'GAPDH', '18S')
   * @param {string} calibratorSample — calibrator/control sample name
   */
  function deltaDeltaCt(ctResults, referenceGene, calibratorSample) {
    const analysis = {};

    // Group by sample
    const bySample = {};
    for (const [, res] of Object.entries(ctResults)) {
      if (res.ct === null) continue;
      const s = res.sample || res.wellId;
      if (!bySample[s]) bySample[s] = {};
      bySample[s][res.target] = res;
    }

    // Calculate calibrator ΔCt
    const calData = bySample[calibratorSample];
    if (!calData) {
      _log(`ΔΔCt: Calibrador "${calibratorSample}" no encontrado`, 'warn');
      return analysis;
    }

    const calRefCt = calData[referenceGene]?.ct;
    if (!calRefCt) {
      _log(`ΔΔCt: Gen de referencia "${referenceGene}" no encontrado en calibrador`, 'warn');
      return analysis;
    }

    for (const [sampleName, targets] of Object.entries(bySample)) {
      const refCt = targets[referenceGene]?.ct;
      if (!refCt) continue;

      for (const [targetName, res] of Object.entries(targets)) {
        if (targetName === referenceGene) continue;

        const deltaCt = res.ct - refCt;

        // Calibrator ΔCt
        const calTargetCt = calData[targetName]?.ct;
        const calDeltaCt = calTargetCt ? calTargetCt - calRefCt : null;

        const ddCt = calDeltaCt != null ? deltaCt - calDeltaCt : null;
        const foldChange = ddCt != null ? Math.pow(2, -ddCt) : null;

        const key = `${sampleName}_${targetName}`;
        analysis[key] = {
          sample: sampleName,
          target: targetName,
          ct: res.ct,
          refCt: refCt,
          deltaCt: parseFloat(deltaCt.toFixed(3)),
          calDeltaCt: calDeltaCt != null ? parseFloat(calDeltaCt.toFixed(3)) : null,
          deltaDeltaCt: ddCt != null ? parseFloat(ddCt.toFixed(3)) : null,
          foldChange: foldChange != null ? parseFloat(foldChange.toFixed(4)) : null,
          log2FC: foldChange != null ? parseFloat((-ddCt).toFixed(3)) : null,
        };
      }
    }

    return analysis;
  }

  /**
   * Calculate amplification efficiency from standard curve.
   * E = 10^(-1/slope) - 1
   *
   * @param {Array} standards — [{logConc, ct}] (log10 concentration vs Ct)
   */
  function amplificationEfficiency(standards) {
    if (standards.length < 3) return { efficiency: null, r2: null, slope: null, intercept: null };

    const n = standards.length;
    let sumX = 0, sumY = 0, sumXX = 0, sumXY = 0, sumYY = 0;

    for (const s of standards) {
      sumX += s.logConc;
      sumY += s.ct;
      sumXX += s.logConc * s.logConc;
      sumXY += s.logConc * s.ct;
      sumYY += s.ct * s.ct;
    }

    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
    const intercept = (sumY - slope * sumX) / n;
    const r2 = Math.pow((n * sumXY - sumX * sumY), 2) /
               ((n * sumXX - sumX * sumX) * (n * sumYY - sumY * sumY));
    const efficiency = (Math.pow(10, -1 / slope) - 1) * 100; // percentage

    return {
      slope: parseFloat(slope.toFixed(4)),
      intercept: parseFloat(intercept.toFixed(4)),
      r2: parseFloat(r2.toFixed(6)),
      efficiency: parseFloat(efficiency.toFixed(2)),
    };
  }

  /**
   * Find melt curve Tm (melting temperature) from -dF/dT peaks.
   */
  function calculateTm(meltData) {
    const results = {};

    for (const [wellId, well] of Object.entries(meltData.wells)) {
      const pts = well.points || [];
      if (pts.length < 5) continue;

      // Use derivative if provided, otherwise calculate from fluorescence
      let derivData;
      if (pts[0].derivative !== undefined && pts.some(p => p.derivative !== 0)) {
        derivData = pts.map(p => ({ temp: p.temperature, deriv: -p.derivative }));
      } else {
        // Numerical derivative: -dF/dT
        derivData = [];
        for (let i = 1; i < pts.length - 1; i++) {
          const dT = pts[i + 1].temperature - pts[i - 1].temperature;
          const dF = pts[i + 1].fluorescence - pts[i - 1].fluorescence;
          derivData.push({ temp: pts[i].temperature, deriv: dT !== 0 ? -dF / dT : 0 });
        }
      }

      // Find peak (maximum of -dF/dT)
      let maxDeriv = -Infinity;
      let tmTemp = null;
      for (const d of derivData) {
        if (d.deriv > maxDeriv) {
          maxDeriv = d.deriv;
          tmTemp = d.temp;
        }
      }

      results[wellId] = {
        tm: tmTemp ? parseFloat(tmTemp.toFixed(2)) : null,
        peakHeight: maxDeriv !== -Infinity ? parseFloat(maxDeriv.toFixed(2)) : null,
        derivCurve: derivData,
      };
    }

    return results;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _atlasHandoff = null;
  let _initialized = false;
  let _currentData = null;    // Last imported dataset
  let _currentDataType = '';  // 'bmg' | 'tecan' | 'qpcr_amp' | 'qpcr_results' | 'qpcr_melt'
  let _ctResults = null;      // Last Ct calculation results
  let _ddCtResults = null;
  let _calibrations = { fluorescence: null, absorbance: null };

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'plate-reader-panel';
    _panel.className = 'pr-panel';
    _panel.innerHTML = `
      <div class="pr-header">
        <span class="pr-title">📊 Plate Reader — Data Analysis</span>
        <div class="pr-toolbar">
          <div class="pr-tab-group">
            <button class="pr-tab active" data-tab="import">Importar</button>
            <button class="pr-tab" data-tab="heatmap">Heatmap</button>
            <button class="pr-tab" data-tab="kinetic">Cinética</button>
            <button class="pr-tab" data-tab="cal">Calibrar</button>
            <button class="pr-tab" data-tab="qpcr">qPCR</button>
            <button class="pr-tab" data-tab="bmg">BMG XML</button>
          </div>
          <button class="pr-close" id="pr-close">✕</button>
        </div>
      </div>
      <div class="pr-body">

        <!-- Import Tab -->
        <div class="pr-tab-content active" id="pr-tc-import">
          <div class="pr-main">
            <div class="pr-import-area">
              <div class="pr-drop-zone" id="pr-drop-zone">
                <div class="pr-drop-icon">📂</div>
                <p class="pr-drop-title">Arrastra archivos aquí o haz clic para seleccionar</p>
                <p class="pr-drop-sub">Formatos soportados:</p>
                <div class="pr-format-list">
                  <div class="pr-format"><b>BMG LABTECH</b> — XML (MARS export) CLARIOstar / FLUOstar / PHERAstar</div>
                  <div class="pr-format"><b>TECAN Magellan</b> — CSV/TSV (Infinite / Spark)</div>
                  <div class="pr-format"><b>Applied Biosystems qPCR</b> — Amplification / Results / Melt Curve (TSV/CSV)</div>
                </div>
                <input type="file" id="pr-file-input" accept=".xml,.csv,.tsv,.txt,.eds" multiple style="display:none"/>
                <button class="pr-btn pr-btn-primary" id="pr-btn-browse">📁 Seleccionar archivo</button>
              </div>
              <div id="pr-import-status" class="pr-import-status"></div>
            </div>
            <div id="pr-data-preview" class="pr-data-preview"></div>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">Archivo importado</div>
              <div id="pr-file-info" class="pr-info-body"><p class="pr-muted">Ningún archivo</p></div>
            </div>
            <div class="pr-section">
              <div class="pr-section-head">Estadísticas</div>
              <div id="pr-stats" class="pr-info-body"><p class="pr-muted">—</p></div>
            </div>
          </div>
        </div>

        <!-- Heatmap Tab -->
        <div class="pr-tab-content" id="pr-tc-heatmap">
          <div class="pr-main">
            <div class="pr-form-row">
              <label>Lectura</label>
              <select id="pr-hm-read" class="pr-select"><option value="0">Lectura 1</option></select>
              <label>Colormap</label>
              <select id="pr-hm-colormap" class="pr-select">
                <option value="viridis">Viridis</option>
                <option value="hot">Hot</option>
                <option value="cool">Cool</option>
                <option value="rdylgn">Red-Yellow-Green</option>
              </select>
              <button class="pr-btn pr-btn-primary" id="pr-btn-render-hm">Renderizar</button>
            </div>
            <div id="pr-heatmap-container" class="pr-heatmap-container"></div>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">Selección de pozos</div>
              <div id="pr-well-info" class="pr-info-body"><p class="pr-muted">Haz clic en un pozo del heatmap</p></div>
            </div>
          </div>
        </div>

        <!-- Kinetic Tab -->
        <div class="pr-tab-content" id="pr-tc-kinetic">
          <div class="pr-main">
            <div class="pr-form-row">
              <label>Pozos</label>
              <input id="pr-kin-wells" class="pr-input" placeholder="A1,A2,B1-B12" spellcheck="false"/>
              <button class="pr-btn pr-btn-primary" id="pr-btn-plot-kin">📈 Graficar</button>
            </div>
            <canvas id="pr-kin-canvas" class="pr-canvas" width="700" height="380"></canvas>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">Análisis cinético</div>
              <div id="pr-kin-analysis" class="pr-info-body"><p class="pr-muted">Grafica para ver análisis</p></div>
            </div>
          </div>
        </div>

        <!-- Absolute calibration tab -->
        <div class="pr-tab-content" id="pr-tc-cal">
          <div class="pr-main">
            <div class="pr-form-row">
              <label>Canal</label>
              <select id="pr-cal-channel" class="pr-select">
                <option value="fluorescence">Fluorescencia (MEFL)</option>
                <option value="absorbance">Absorbancia (partículas)</option>
              </select>
              <label>Tabla</label>
              <select id="pr-cal-mode" class="pr-select">
                <option value="amount">cantidad señal</option>
                <option value="fluorescein">µM µL señal</option>
                <option value="particles">partículas/mL µL señal</option>
              </select>
            </div>
            <div class="pr-form-row">
              <label>Instrumento</label>
              <input id="pr-cal-instrument" class="pr-input pr-input-sm" placeholder="CLARIOstar" spellcheck="false"/>
              <label>Ganancia</label>
              <input id="pr-cal-gain" class="pr-input pr-input-xs" type="number" placeholder="1000"/>
              <label>Lote</label>
              <input id="pr-cal-lot" class="pr-input pr-input-sm" placeholder="FL-2026-014" spellcheck="false"/>
              <label>Fecha</label>
              <input id="pr-cal-date" class="pr-input pr-input-sm" type="date"/>
            </div>
            <div class="pr-form-row">
              <label>Blanco</label>
              <input id="pr-cal-blank" class="pr-input" placeholder="10 11 9" spellcheck="false"/>
              <button class="pr-btn pr-btn-primary" id="pr-btn-cal-fit">Ajustar</button>
              <button class="pr-btn" id="pr-btn-cal-convert">Convertir placa</button>
            </div>
            <textarea id="pr-cal-table" class="pr-code-editor" spellcheck="false" placeholder="# cantidad señal&#10;1 110&#10;2 120&#10;4 140&#10;8 180"></textarea>
            <div id="pr-cal-results" class="pr-data-preview"></div>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">Unidades absolutas</div>
              <div id="pr-cal-summary" class="pr-info-body"><p class="pr-muted">Ajusta una serie de fluoresceína o de partículas. El módulo resta el blanco, recorta saturación y ruido, y devuelve MEFL o partículas equivalentes.</p></div>
            </div>
            <div class="pr-section">
              <div class="pr-section-head">Procedencia</div>
              <div id="pr-cal-provenance" class="pr-info-body"><p class="pr-muted">Instrumento, ganancia, lote, fecha, factor y su error.</p></div>
            </div>
          </div>
        </div>

        <!-- qPCR Tab -->
        <div class="pr-tab-content" id="pr-tc-qpcr">
          <div class="pr-main">
            <div class="pr-form-row">
              <label>Tipo</label>
              <select id="pr-qpcr-type" class="pr-select">
                <option value="amplification">Curvas de amplificación</option>
                <option value="melt">Curva de melting</option>
                <option value="ddct">ΔΔCt (Livak)</option>
                <option value="efficiency">Eficiencia (std curve)</option>
              </select>
              <label>Gen ref</label>
              <input id="pr-qpcr-ref" class="pr-input pr-input-sm" placeholder="GAPDH" spellcheck="false" value="GAPDH"/>
              <label>Calibrador</label>
              <input id="pr-qpcr-cal" class="pr-input pr-input-sm" placeholder="Control" spellcheck="false" value="Control"/>
              <button class="pr-btn pr-btn-primary" id="pr-btn-qpcr-analyze">🧬 Analizar</button>
            </div>
            <div class="pr-form-row">
              <label>Baseline</label>
              <input id="pr-qpcr-bl-start" class="pr-input pr-input-xs" type="number" value="3" min="1"/>
              <span class="pr-muted">—</span>
              <input id="pr-qpcr-bl-end" class="pr-input pr-input-xs" type="number" value="15" min="1"/>
              <label>Threshold</label>
              <input id="pr-qpcr-threshold" class="pr-input pr-input-sm" type="number" step="0.01" placeholder="auto"/>
              <label class="pr-check"><input type="checkbox" id="pr-qpcr-auto-th" checked/> Auto</label>
            </div>
            <canvas id="pr-qpcr-canvas" class="pr-canvas" width="700" height="380"></canvas>
            <div id="pr-qpcr-table-container" class="pr-table-container"></div>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">Resultados qPCR</div>
              <div id="pr-qpcr-results" class="pr-info-body"><p class="pr-muted">Importa datos qPCR</p></div>
            </div>
            <div class="pr-section">
              <div class="pr-section-head">Referencia</div>
              <div class="pr-info-body">
                <p class="pr-muted" style="font-size:8px">Ct = ciclo donde ΔRn cruza threshold</p>
                <p class="pr-muted" style="font-size:8px">ΔCt = Ct(target) − Ct(ref)</p>
                <p class="pr-muted" style="font-size:8px">ΔΔCt = ΔCt(sample) − ΔCt(calibrator)</p>
                <p class="pr-muted" style="font-size:8px">Fold change = 2^(−ΔΔCt)</p>
                <p class="pr-muted" style="font-size:8px">E = 10^(−1/slope) − 1 (std curve)</p>
                <p class="pr-muted" style="font-size:8px">Livak & Schmittgen (2001) Methods 25:402</p>
              </div>
            </div>
          </div>
        </div>

        <!-- BMG XML Generator Tab -->
        <div class="pr-tab-content" id="pr-tc-bmg">
          <div class="pr-main">
            <div class="pr-form-row">
              <label>Nombre</label>
              <input id="pr-bmg-name" class="pr-input" value="OD600 Growth Curve" spellcheck="false"/>
              <label>Modo</label>
              <select id="pr-bmg-mode" class="pr-select">
                <option value="Absorbance">Absorbance (OD)</option>
                <option value="Fluorescence Intensity">Fluorescence Intensity</option>
                <option value="Fluorescence Polarization">Fluorescence Polarization</option>
                <option value="Luminescence">Luminescence</option>
                <option value="AlphaScreen">AlphaScreen</option>
                <option value="TRF">Time-Resolved Fluorescence</option>
              </select>
              <label>Formato</label>
              <select id="pr-bmg-format" class="pr-select">
                <option value="96">96-well</option>
                <option value="384">384-well</option>
              </select>
            </div>
            <div class="pr-form-row">
              <label>Ex (nm)</label>
              <input id="pr-bmg-ex" class="pr-input pr-input-xs" type="number" value="485"/>
              <label>Em (nm)</label>
              <input id="pr-bmg-em" class="pr-input pr-input-xs" type="number" value="520"/>
              <label>Gain</label>
              <input id="pr-bmg-gain" class="pr-input pr-input-xs" type="number" value="1000"/>
              <label>Flashes</label>
              <input id="pr-bmg-flashes" class="pr-input pr-input-xs" type="number" value="20"/>
              <label>Focus (mm)</label>
              <input id="pr-bmg-focus" class="pr-input pr-input-xs" type="number" value="4.2" step="0.1"/>
              <label>Temp (°C)</label>
              <input id="pr-bmg-temp" class="pr-input pr-input-xs" type="number" value="37"/>
            </div>
            <div class="pr-form-row">
              <label class="pr-check"><input type="checkbox" id="pr-bmg-kinetic"/> Kinetic</label>
              <label>Ciclos</label>
              <input id="pr-bmg-cycles" class="pr-input pr-input-xs" type="number" value="60" min="1"/>
              <label>Intervalo (s)</label>
              <input id="pr-bmg-interval" class="pr-input pr-input-xs" type="number" value="600" min="1"/>
              <label>Shaking</label>
              <select id="pr-bmg-shaking" class="pr-select">
                <option value="None">None</option>
                <option value="Linear">Linear</option>
                <option value="Orbital">Orbital</option>
                <option value="DoubleOrbital">Double Orbital</option>
              </select>
              <button class="pr-btn pr-btn-primary" id="pr-btn-gen-bmg">⚙️ Generar XML</button>
              <button class="pr-btn" id="pr-btn-download-bmg">⬇ Descargar</button>
            </div>
            <textarea id="pr-bmg-editor" class="pr-code-editor" spellcheck="false" placeholder="<!-- XML del protocolo BMG LABTECH -->"></textarea>
          </div>
          <div class="pr-sidebar">
            <div class="pr-section">
              <div class="pr-section-head">BMG LABTECH Modes</div>
              <div class="pr-info-body">
                <div class="pr-info-row"><span>Absorbance</span><b>OD600, A260/280, Bradford</b></div>
                <div class="pr-info-row"><span>Fluorescence</span><b>GFP (485/520), mCherry (587/610)</b></div>
                <div class="pr-info-row"><span>FP</span><b>Binding assays (485/520)</b></div>
                <div class="pr-info-row"><span>Luminescence</span><b>Luciferase, ATP (RLU)</b></div>
                <div class="pr-info-row"><span>AlphaScreen</span><b>Proximity (680→615)</b></div>
                <div class="pr-info-row"><span>TRF</span><b>Eu/Tb TR-FRET</b></div>
              </div>
            </div>
            <div class="pr-section">
              <div class="pr-section-head">Instrumentos</div>
              <div class="pr-info-body">
                <p class="pr-muted" style="font-size:8px">CLARIOstar Plus — Multi-mode UV/Vis/FL/LUM</p>
                <p class="pr-muted" style="font-size:8px">FLUOstar Omega — Fluorescence/Abs/Lum</p>
                <p class="pr-muted" style="font-size:8px">PHERAstar FSX — HTS multi-mode</p>
                <p class="pr-muted" style="font-size:8px">SPECTROstar Nano — UV/Vis spectrometer</p>
              </div>
            </div>
          </div>
        </div>

      </div>
      <div class="pr-statusbar">
        <span id="pr-status">Plate Reader Engine — Arrastra archivos BMG XML / TECAN CSV / qPCR para comenzar</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _bindEvents();
  }

  function _bindEvents() {
    // Close
    _panel.querySelector('#pr-close').addEventListener('click', hide);

    // Tabs
    _panel.querySelectorAll('.pr-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.pr-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.pr-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#pr-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // File import
    const dropZone = _panel.querySelector('#pr-drop-zone');
    const fileInput = _panel.querySelector('#pr-file-input');

    _panel.querySelector('#pr-btn-browse').addEventListener('click', () => fileInput.click());

    fileInput.addEventListener('change', (e) => {
      if (e.target.files.length > 0) _importFiles(e.target.files);
    });

    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('pr-drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('pr-drag-over'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('pr-drag-over');
      if (e.dataTransfer.files.length > 0) _importFiles(e.dataTransfer.files);
    });

    // Heatmap
    _panel.querySelector('#pr-btn-render-hm').addEventListener('click', _renderHeatmap);

    // Kinetic
    _panel.querySelector('#pr-btn-plot-kin').addEventListener('click', _plotKinetic);

    // Absolute calibration
    _panel.querySelector('#pr-btn-cal-fit').addEventListener('click', _fitAbsoluteCalibration);
    _panel.querySelector('#pr-btn-cal-convert').addEventListener('click', _convertImportedPlate);

    // qPCR
    _panel.querySelector('#pr-btn-qpcr-analyze').addEventListener('click', _analyzeQPCR);

    // BMG
    _panel.querySelector('#pr-btn-gen-bmg').addEventListener('click', _generateBMG);
    _panel.querySelector('#pr-btn-download-bmg').addEventListener('click', () => {
      const xml = _panel.querySelector('#pr-bmg-editor').value;
      if (!xml.trim()) return;
      const name = _panel.querySelector('#pr-bmg-name').value || 'bmg_protocol';
      _downloadFile(xml, name.replace(/[^a-zA-Z0-9_-]/g, '_') + '.xml', 'text/xml');
    });
  }

  // ── File Import ───────────────────────────────────────────────

  async function _importFiles(fileList) {
    for (const file of fileList) {
      _setStatus(`Importando: ${file.name}...`);

      try {
        const text = await file.text();
        const ext = file.name.split('.').pop().toLowerCase();

        if (ext === 'xml') {
          _currentData = parseBMGXml(text);
          _currentDataType = 'bmg';
        } else if (ext === 'csv' || ext === 'tsv') {
          // Auto-detect: TECAN vs qPCR
          if (/well\s*(position)?.*cycle/i.test(text.slice(0, 2000))) {
            // Likely qPCR amplification data
            _currentData = parseEDSAmplification(text);
            _currentDataType = 'qpcr_amp';
          } else if (/well.*\bC[Tt]\b/i.test(text.slice(0, 2000))) {
            // qPCR results
            _currentData = parseEDSResults(text);
            _currentDataType = 'qpcr_results';
          } else if (/well.*temperature/i.test(text.slice(0, 2000))) {
            _currentData = parseMeltCurve(text);
            _currentDataType = 'qpcr_melt';
          } else {
            // TECAN CSV
            _currentData = parseTecanCSV(text);
            _currentDataType = 'tecan';
          }
        } else if (ext === 'txt') {
          // QuantStudio exports are often .txt (tab-delimited)
          if (/well\s*(position)?.*cycle/i.test(text.slice(0, 2000))) {
            _currentData = parseEDSAmplification(text);
            _currentDataType = 'qpcr_amp';
          } else if (/well.*\bC[Tt]\b/i.test(text.slice(0, 2000))) {
            _currentData = parseEDSResults(text);
            _currentDataType = 'qpcr_results';
          } else if (/well.*temperature/i.test(text.slice(0, 2000))) {
            _currentData = parseMeltCurve(text);
            _currentDataType = 'qpcr_melt';
          } else {
            _currentData = parseTecanCSV(text);
            _currentDataType = 'tecan';
          }
        } else {
          throw new Error(`Formato no soportado: .${ext}`);
        }

        _updateImportUI(file);
        _setStatus(`Importado: ${file.name} (${_currentDataType}) ✓`);
        window.dispatchEvent(new CustomEvent('plate-reader-data-imported', {
          detail: {
            fileName: file.name,
            dataType: _currentDataType,
            wellCount: Object.keys(_currentData?.wells || {}).length,
            instrument: _currentData?.instrument || '',
          },
        }));
      } catch (e) {
        _setStatus(`Error importando ${file.name}: ${e.message}`);
        _log(`Import error: ${e.message}`, 'error');
      }
    }
  }

  function _updateImportUI(file) {
    const infoEl = _panel.querySelector('#pr-file-info');
    const statsEl = _panel.querySelector('#pr-stats');
    const previewEl = _panel.querySelector('#pr-data-preview');

    // File info
    infoEl.innerHTML = `
      <div class="pr-info-row"><span>Archivo</span><b>${file.name}</b></div>
      <div class="pr-info-row"><span>Tamaño</span><b>${(file.size / 1024).toFixed(1)} KB</b></div>
      <div class="pr-info-row"><span>Tipo</span><b>${_currentDataType}</b></div>
      <div class="pr-info-row"><span>Instrumento</span><b>${_currentData.instrument || '?'}</b></div>
    `;

    // Stats
    const numWells = Object.keys(_currentData.wells || {}).length;
    let statsHtml = `<div class="pr-info-row"><span>Pozos</span><b>${numWells}</b></div>`;

    if (_currentDataType === 'bmg') {
      statsHtml += `
        <div class="pr-info-row"><span>Modo</span><b>${_currentData.measurementMode || '?'}</b></div>
        <div class="pr-info-row"><span>Ciclos</span><b>${_currentData.numCycles}</b></div>
        <div class="pr-info-row"><span>Formato</span><b>${_currentData.plateFormat}-well</b></div>
        <div class="pr-info-row"><span>Wavelengths</span><b>${_currentData.wavelengths.map(w => w.excitation ? `Ex${w.excitation}/Em${w.emission}` : `Abs${w.absorbance}`).join(', ') || '—'}</b></div>
      `;
    } else if (_currentDataType === 'tecan') {
      statsHtml += `
        <div class="pr-info-row"><span>Modo</span><b>${_currentData.mode || '?'}</b></div>
        <div class="pr-info-row"><span>Wavelength</span><b>${_currentData.wavelength || '?'}</b></div>
        <div class="pr-info-row"><span>Lecturas</span><b>${_currentData.reads.length}</b></div>
        <div class="pr-info-row"><span>Temp</span><b>${_currentData.temperature || '—'}°C</b></div>
      `;
    } else if (_currentDataType === 'qpcr_amp') {
      statsHtml += `
        <div class="pr-info-row"><span>Ciclos</span><b>${_currentData.numCycles}</b></div>
        <div class="pr-info-row"><span>Targets</span><b>${_currentData.targets.join(', ')}</b></div>
        <div class="pr-info-row"><span>Samples</span><b>${_currentData.samples.length}</b></div>
      `;
    } else if (_currentDataType === 'qpcr_results') {
      statsHtml += `
        <div class="pr-info-row"><span>Targets</span><b>${_currentData.targets.join(', ')}</b></div>
        <div class="pr-info-row"><span>Samples</span><b>${_currentData.samples.length}</b></div>
      `;
    }
    statsEl.innerHTML = statsHtml;

    // Data preview table
    let tblHtml = '<table class="pr-data-table"><thead><tr>';

    if (_currentDataType === 'bmg' || _currentDataType === 'tecan') {
      tblHtml += '<th>Pozo</th><th>Valor</th>';
      tblHtml += '</tr></thead><tbody>';
      const wells = _currentData.wells;
      const wellIds = Object.keys(wells).sort(_wellSort);
      for (const w of wellIds.slice(0, 48)) {
        const well = wells[w];
        const val = _currentDataType === 'bmg'
          ? (well.raw[0] ?? well.calc[0] ?? '—')
          : (well.values?.[0] ?? '—');
        tblHtml += `<tr><td>${w}</td><td>${typeof val === 'number' ? val.toFixed(3) : val}</td></tr>`;
      }
    } else if (_currentDataType === 'qpcr_results') {
      tblHtml += '<th>Pozo</th><th>Target</th><th>Sample</th><th>Ct</th><th>Task</th>';
      tblHtml += '</tr></thead><tbody>';
      for (const [, r] of Object.entries(_currentData.wells).slice(0, 48)) {
        tblHtml += `<tr><td>${r.wellId}</td><td>${r.target}</td><td>${r.sample}</td><td>${r.ct ?? 'Undet.'}</td><td>${r.task}</td></tr>`;
      }
    } else if (_currentDataType === 'qpcr_amp') {
      tblHtml += '<th>Pozo</th><th>Target</th><th>Ciclos</th>';
      tblHtml += '</tr></thead><tbody>';
      for (const [, r] of Object.entries(_currentData.wells).slice(0, 48)) {
        tblHtml += `<tr><td>${r.wellId}</td><td>${r.target}</td><td>${r.cycles.length}</td></tr>`;
      }
    }

    tblHtml += '</tbody></table>';
    if (numWells > 48) tblHtml += `<p class="pr-muted">Mostrando 48 de ${numWells} pozos</p>`;
    previewEl.innerHTML = tblHtml;

    // Update heatmap read selector
    if (_currentDataType === 'tecan' && _currentData.reads.length > 1) {
      const sel = _panel.querySelector('#pr-hm-read');
      sel.innerHTML = '';
      _currentData.reads.forEach((r, i) => {
        const opt = document.createElement('option');
        opt.value = i;
        opt.textContent = `Lectura ${i + 1}`;
        sel.appendChild(opt);
      });
    }
  }

  // ── Heatmap Rendering ────────────────────────────────────────

  function _renderHeatmap() {
    if (!_currentData) { _setStatus('No hay datos importados'); return; }

    const container = _panel.querySelector('#pr-heatmap-container');
    const readIdx = parseInt(_panel.querySelector('#pr-hm-read').value) || 0;
    const colormap = _panel.querySelector('#pr-hm-colormap').value;

    let wellValues = {};

    if (_currentDataType === 'bmg') {
      for (const [id, w] of Object.entries(_currentData.wells)) {
        wellValues[id] = w.raw[readIdx] ?? w.calc[readIdx] ?? w.raw[0] ?? null;
      }
    } else if (_currentDataType === 'tecan') {
      const read = _currentData.reads[readIdx];
      if (read) wellValues = { ...read.data };
    } else if (_currentDataType === 'qpcr_results') {
      for (const [, r] of Object.entries(_currentData.wells)) {
        wellValues[r.wellId] = r.ct;
      }
    } else {
      _setStatus('Heatmap no disponible para este tipo de datos');
      return;
    }

    const format = _currentDataType === 'bmg' ? _currentData.plateFormat : 96;
    const svg = renderPlateHeatmap(wellValues, {
      plateFormat: format,
      colormap,
      title: _currentDataType === 'bmg' ? (_currentData.testName || 'BMG LABTECH') :
             _currentDataType === 'tecan' ? (_currentData.label || 'TECAN') : 'qPCR Ct',
      unit: _currentDataType === 'qpcr_results' ? 'Ct' : (_currentData.mode || ''),
    });

    container.innerHTML = svg;
    _setStatus('Heatmap renderizado ✓');
  }

  // ── Kinetic Plotting ─────────────────────────────────────────

  function _plotKinetic() {
    if (!_currentData) { _setStatus('No hay datos importados'); return; }

    const wellsStr = _panel.querySelector('#pr-kin-wells').value.trim();
    const wellIds = _expandWellRange(wellsStr || 'A1,A2,A3');
    const canvas = _panel.querySelector('#pr-kin-canvas');
    const analysisEl = _panel.querySelector('#pr-kin-analysis');

    const series = [];
    let xLabel = 'Lectura';
    let yLabel = 'Valor';

    if (_currentDataType === 'bmg') {
      xLabel = _currentData.kineticInterval ? 'Tiempo (min)' : 'Ciclo';
      yLabel = _currentData.measurementMode || 'RFU';

      for (const wellId of wellIds) {
        const well = _currentData.wells[wellId];
        if (!well) continue;
        const data = well.kinetic.length > 0
          ? well.kinetic.map(k => ({
              x: _currentData.kineticInterval ? (k.time || k.cycle * _currentData.kineticInterval) / 60 : k.cycle,
              y: k.value,
            }))
          : well.raw.map((v, i) => ({ x: i + 1, y: v }));
        series.push({ label: wellId, data });
      }
    } else if (_currentDataType === 'tecan') {
      xLabel = 'Lectura #';
      yLabel = _currentData.mode || 'Valor';

      for (const wellId of wellIds) {
        const well = _currentData.wells[wellId];
        if (!well) continue;
        series.push({ label: wellId, data: well.values.map((v, i) => ({ x: i + 1, y: v ?? 0 })) });
      }
    } else {
      _setStatus('Cinética: usa datos BMG o TECAN');
      return;
    }

    renderChart(canvas, {
      series,
      xLabel,
      yLabel,
      title: 'Curvas Cinéticas',
    });

    // Analysis
    let aHtml = '';
    for (const s of series) {
      const vals = s.data.map(p => p.y);
      const max = Math.max(...vals);
      const min = Math.min(...vals);
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      aHtml += `<div class="pr-info-row"><span>${s.label}</span><b>max=${max.toFixed(2)}, min=${min.toFixed(2)}, µ=${mean.toFixed(2)}</b></div>`;
    }
    analysisEl.innerHTML = aHtml || '<p class="pr-muted">—</p>';

    _setStatus(`Cinética: ${series.length} pozos graficados ✓`);
  }

  // ── qPCR Analysis ────────────────────────────────────────────

  function _analyzeQPCR() {
    if (!_currentData) { _setStatus('No hay datos qPCR importados'); return; }

    const type = _panel.querySelector('#pr-qpcr-type').value;
    const canvas = _panel.querySelector('#pr-qpcr-canvas');
    const resultsEl = _panel.querySelector('#pr-qpcr-results');
    const tableEl = _panel.querySelector('#pr-qpcr-table-container');

    if (type === 'amplification') {
      _plotAmplification(canvas, resultsEl, tableEl);
    } else if (type === 'melt') {
      _plotMeltCurve(canvas, resultsEl, tableEl);
    } else if (type === 'ddct') {
      _runDDCt(resultsEl, tableEl);
    } else if (type === 'efficiency') {
      _runEfficiency(resultsEl, tableEl);
    }
  }

  function _plotAmplification(canvas, resultsEl, tableEl) {
    if (_currentDataType !== 'qpcr_amp') {
      _setStatus('Importa datos de amplificación (.txt/.csv con Well, Cycle, Rn, ΔRn)');
      return;
    }

    const blStart = parseInt(_panel.querySelector('#pr-qpcr-bl-start').value) || 3;
    const blEnd = parseInt(_panel.querySelector('#pr-qpcr-bl-end').value) || 15;
    const autoTh = _panel.querySelector('#pr-qpcr-auto-th').checked;
    const manualTh = parseFloat(_panel.querySelector('#pr-qpcr-threshold').value);

    _ctResults = calculateCt(_currentData, {
      baselineStart: blStart,
      baselineEnd: blEnd,
      autoThreshold: autoTh,
      threshold: !autoTh && manualTh ? manualTh : undefined,
    });

    // Plot amplification curves
    const series = [];
    for (const [key, res] of Object.entries(_ctResults)) {
      const data = res.correctedValues.map((v, i) => ({ x: i + 1, y: v }));
      series.push({ label: `${res.wellId} ${res.target}`, data });
    }

    // Add threshold line
    const firstRes = Object.values(_ctResults)[0];
    if (firstRes) {
      const thVal = firstRes.threshold;
      _panel.querySelector('#pr-qpcr-threshold').value = thVal.toFixed(4);
      series.push({
        label: `Threshold (${thVal.toFixed(3)})`,
        data: [{ x: 1, y: thVal }, { x: _currentData.numCycles, y: thVal }],
        color: '#f85149',
      });
    }

    renderChart(canvas, {
      series,
      xLabel: 'Ciclo',
      yLabel: 'ΔRn (baseline-corrected)',
      title: 'Curvas de Amplificación qPCR',
    });

    // Results table
    let html = '<table class="pr-data-table"><thead><tr><th>Well</th><th>Target</th><th>Sample</th><th>Ct</th><th>Max ΔRn</th></tr></thead><tbody>';
    for (const [, res] of Object.entries(_ctResults)) {
      const ctStr = res.ct != null ? res.ct.toFixed(2) : '<span style="color:#f85149">Undet.</span>';
      html += `<tr><td>${res.wellId}</td><td>${res.target}</td><td>${res.sample}</td><td>${ctStr}</td><td>${res.maxDeltaRn.toFixed(3)}</td></tr>`;
    }
    html += '</tbody></table>';
    tableEl.innerHTML = html;

    // Summary
    const ctVals = Object.values(_ctResults).filter(r => r.ct != null).map(r => r.ct);
    resultsEl.innerHTML = `
      <div class="pr-info-row"><span>Wells</span><b>${Object.keys(_ctResults).length}</b></div>
      <div class="pr-info-row"><span>Detectados</span><b>${ctVals.length}</b></div>
      <div class="pr-info-row"><span>Ct min</span><b>${ctVals.length ? Math.min(...ctVals).toFixed(2) : '—'}</b></div>
      <div class="pr-info-row"><span>Ct max</span><b>${ctVals.length ? Math.max(...ctVals).toFixed(2) : '—'}</b></div>
      <div class="pr-info-row"><span>Ct mean</span><b>${ctVals.length ? (ctVals.reduce((a, b) => a + b, 0) / ctVals.length).toFixed(2) : '—'}</b></div>
      <div class="pr-info-row"><span>Threshold</span><b>${firstRes?.threshold?.toFixed(4) || '—'}</b></div>
      <div class="pr-info-row"><span>Baseline</span><b>${blStart}–${blEnd}</b></div>
    `;

    _setStatus(`qPCR: ${ctVals.length} wells con Ct detectado ✓`);
  }

  function _plotMeltCurve(canvas, resultsEl, tableEl) {
    let meltData;
    if (_currentDataType === 'qpcr_melt') {
      meltData = _currentData;
    } else {
      _setStatus('Importa datos de melt curve (.txt/.csv con Well, Temperature, Fluorescence)');
      return;
    }

    const tmResults = calculateTm(meltData);

    // Plot -dF/dT curves
    const series = [];
    for (const [wellId, res] of Object.entries(tmResults)) {
      if (!res.derivCurve) continue;
      series.push({
        label: `${wellId} (Tm=${res.tm ?? '?'}°C)`,
        data: res.derivCurve.map(d => ({ x: d.temp, y: d.deriv })),
      });
    }

    renderChart(canvas, {
      series,
      xLabel: 'Temperatura (°C)',
      yLabel: '-dF/dT',
      title: 'Curva de Melting (-dF/dT)',
    });

    // Results
    let html = '<table class="pr-data-table"><thead><tr><th>Well</th><th>Tm (°C)</th><th>Peak</th></tr></thead><tbody>';
    for (const [wellId, res] of Object.entries(tmResults)) {
      html += `<tr><td>${wellId}</td><td>${res.tm ?? '—'}</td><td>${res.peakHeight?.toFixed(1) ?? '—'}</td></tr>`;
    }
    html += '</tbody></table>';
    tableEl.innerHTML = html;

    const tms = Object.values(tmResults).filter(r => r.tm).map(r => r.tm);
    resultsEl.innerHTML = `
      <div class="pr-info-row"><span>Wells</span><b>${Object.keys(tmResults).length}</b></div>
      <div class="pr-info-row"><span>Tm min</span><b>${tms.length ? Math.min(...tms).toFixed(1) + '°C' : '—'}</b></div>
      <div class="pr-info-row"><span>Tm max</span><b>${tms.length ? Math.max(...tms).toFixed(1) + '°C' : '—'}</b></div>
      <div class="pr-info-row"><span>Tm mean</span><b>${tms.length ? (tms.reduce((a, b) => a + b, 0) / tms.length).toFixed(1) + '°C' : '—'}</b></div>
    `;

    _setStatus(`Melt curve: ${tms.length} Tm detectados ✓`);
  }

  function _runDDCt(resultsEl, tableEl) {
    if (!_ctResults && _currentDataType !== 'qpcr_results') {
      _setStatus('Primero analiza amplificación o importa resultados qPCR');
      return;
    }

    const refGene = _panel.querySelector('#pr-qpcr-ref').value.trim();
    const calibrator = _panel.querySelector('#pr-qpcr-cal').value.trim();

    if (!refGene || !calibrator) {
      _setStatus('Especifica gen de referencia (ej. GAPDH) y calibrador (ej. Control)');
      return;
    }

    // If we have results, use them; else use Ct from amplification
    let ctData;
    if (_ctResults) {
      ctData = _ctResults;
    } else if (_currentDataType === 'qpcr_results') {
      // Convert results to ctResults-like format
      ctData = {};
      for (const [key, r] of Object.entries(_currentData.wells)) {
        ctData[key] = { wellId: r.wellId, target: r.target, sample: r.sample, ct: r.ct };
      }
    }

    _ddCtResults = deltaDeltaCt(ctData, refGene, calibrator);

    // Table
    let html = '<table class="pr-data-table"><thead><tr>' +
      '<th>Sample</th><th>Target</th><th>Ct</th><th>Ref Ct</th><th>ΔCt</th><th>ΔΔCt</th><th>Fold Change</th><th>Log₂FC</th>' +
      '</tr></thead><tbody>';

    for (const [, r] of Object.entries(_ddCtResults)) {
      html += `<tr>
        <td>${r.sample}</td><td>${r.target}</td>
        <td>${r.ct?.toFixed(2) ?? '—'}</td><td>${r.refCt?.toFixed(2) ?? '—'}</td>
        <td>${r.deltaCt?.toFixed(3) ?? '—'}</td><td>${r.deltaDeltaCt?.toFixed(3) ?? '—'}</td>
        <td style="font-weight:600;color:${(r.foldChange ?? 0) > 1 ? '#3fb950' : '#f85149'}">${r.foldChange?.toFixed(3) ?? '—'}</td>
        <td>${r.log2FC?.toFixed(3) ?? '—'}</td>
      </tr>`;
    }
    html += '</tbody></table>';
    tableEl.innerHTML = html;

    // Summary
    const fcs = Object.values(_ddCtResults).filter(r => r.foldChange != null).map(r => r.foldChange);
    resultsEl.innerHTML = `
      <div class="pr-info-row"><span>Método</span><b>ΔΔCt (Livak 2001)</b></div>
      <div class="pr-info-row"><span>Gen ref</span><b>${refGene}</b></div>
      <div class="pr-info-row"><span>Calibrador</span><b>${calibrator}</b></div>
      <div class="pr-info-row"><span>Muestras</span><b>${fcs.length}</b></div>
      <div class="pr-info-row"><span>Max FC</span><b>${fcs.length ? Math.max(...fcs).toFixed(3) : '—'}</b></div>
      <div class="pr-info-row"><span>Min FC</span><b>${fcs.length ? Math.min(...fcs).toFixed(3) : '—'}</b></div>
    `;

    _setStatus(`ΔΔCt: ${fcs.length} muestras analizadas (método Livak) ✓`);
  }

  function _runEfficiency(resultsEl, tableEl) {
    _setStatus('Eficiencia: introduce datos de curva estándar en la tabla');

    // Show input form for standard curve data
    tableEl.innerHTML = `
      <div class="pr-std-form">
        <p class="pr-muted">Introduce valores de la curva estándar (log₁₀[concentración] vs Ct)</p>
        <table class="pr-data-table" id="pr-std-table">
          <thead><tr><th>log₁₀(conc)</th><th>Ct</th><th>⨉</th></tr></thead>
          <tbody>
            <tr><td><input class="pr-input pr-input-xs pr-std-logc" value="5" type="number" step="0.1"/></td><td><input class="pr-input pr-input-xs pr-std-ct" value="15.2" type="number" step="0.1"/></td><td></td></tr>
            <tr><td><input class="pr-input pr-input-xs pr-std-logc" value="4" type="number" step="0.1"/></td><td><input class="pr-input pr-input-xs pr-std-ct" value="18.5" type="number" step="0.1"/></td><td></td></tr>
            <tr><td><input class="pr-input pr-input-xs pr-std-logc" value="3" type="number" step="0.1"/></td><td><input class="pr-input pr-input-xs pr-std-ct" value="21.8" type="number" step="0.1"/></td><td></td></tr>
            <tr><td><input class="pr-input pr-input-xs pr-std-logc" value="2" type="number" step="0.1"/></td><td><input class="pr-input pr-input-xs pr-std-ct" value="25.1" type="number" step="0.1"/></td><td></td></tr>
            <tr><td><input class="pr-input pr-input-xs pr-std-logc" value="1" type="number" step="0.1"/></td><td><input class="pr-input pr-input-xs pr-std-ct" value="28.4" type="number" step="0.1"/></td><td></td></tr>
          </tbody>
        </table>
        <button class="pr-btn pr-btn-primary" id="pr-btn-calc-eff">📐 Calcular eficiencia</button>
      </div>
    `;

    _panel.querySelector('#pr-btn-calc-eff').addEventListener('click', () => {
      const logcs = _panel.querySelectorAll('.pr-std-logc');
      const cts = _panel.querySelectorAll('.pr-std-ct');
      const standards = [];
      for (let i = 0; i < logcs.length; i++) {
        const lc = parseFloat(logcs[i].value);
        const ct = parseFloat(cts[i].value);
        if (!isNaN(lc) && !isNaN(ct)) standards.push({ logConc: lc, ct });
      }

      const eff = amplificationEfficiency(standards);

      // Plot standard curve
      const canvas = _panel.querySelector('#pr-qpcr-canvas');
      const data = standards.map(s => ({ x: s.logConc, y: s.ct }));
      // Add trendline
      const x1 = Math.min(...standards.map(s => s.logConc)) - 0.5;
      const x2 = Math.max(...standards.map(s => s.logConc)) + 0.5;
      const trendline = [
        { x: x1, y: eff.slope * x1 + eff.intercept },
        { x: x2, y: eff.slope * x2 + eff.intercept },
      ];

      renderChart(canvas, {
        series: [
          { label: 'Standards', data, color: '#58a6ff' },
          { label: `y = ${eff.slope}x + ${eff.intercept}`, data: trendline, color: '#f85149' },
        ],
        xLabel: 'log₁₀(concentración)',
        yLabel: 'Ct',
        title: 'Curva Estándar — Eficiencia de Amplificación',
      });

      const effColor = eff.efficiency >= 90 && eff.efficiency <= 110 ? '#3fb950' :
                        eff.efficiency >= 80 && eff.efficiency <= 120 ? '#d29922' : '#f85149';

      resultsEl.innerHTML = `
        <div class="pr-info-row"><span>Eficiencia</span><b style="color:${effColor}">${eff.efficiency}%</b></div>
        <div class="pr-info-row"><span>Slope</span><b>${eff.slope}</b></div>
        <div class="pr-info-row"><span>Intercept</span><b>${eff.intercept}</b></div>
        <div class="pr-info-row"><span>R²</span><b>${eff.r2}</b></div>
        <div class="pr-info-row"><span>Puntos</span><b>${standards.length}</b></div>
        <div class="pr-info-row"><span>Rango ideal</span><b style="color:#3fb950">90-110%</b></div>
      `;

      _setStatus(`Eficiencia: ${eff.efficiency}% (R²=${eff.r2}) ✓`);
    });
  }

  // ── BMG XML Generator ────────────────────────────────────────

  function _generateBMG() {
    const config = {
      name: _panel.querySelector('#pr-bmg-name').value,
      mode: _panel.querySelector('#pr-bmg-mode').value,
      plateFormat: parseInt(_panel.querySelector('#pr-bmg-format').value),
      excitation: parseInt(_panel.querySelector('#pr-bmg-ex').value),
      emission: parseInt(_panel.querySelector('#pr-bmg-em').value),
      gain: parseInt(_panel.querySelector('#pr-bmg-gain').value),
      flashes: parseInt(_panel.querySelector('#pr-bmg-flashes').value),
      focusHeight: parseFloat(_panel.querySelector('#pr-bmg-focus').value),
      temperature: parseFloat(_panel.querySelector('#pr-bmg-temp').value),
      kinetic: _panel.querySelector('#pr-bmg-kinetic').checked,
      cycles: parseInt(_panel.querySelector('#pr-bmg-cycles').value),
      interval: parseInt(_panel.querySelector('#pr-bmg-interval').value),
      shaking: _panel.querySelector('#pr-bmg-shaking').value,
    };

    const xml = generateBMGProtocol(config);
    _panel.querySelector('#pr-bmg-editor').value = xml;
    _setStatus(`BMG XML generado: ${config.name} (${config.mode}) ✓`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ Plate Reader Engine — 12.2 ═══════ */

.pr-panel {
  display: none; flex-direction: column;
  background: #0d1117; border: 1px solid #30363d; border-radius: 8px;
  margin: var(--tool-surface-gap, 8px); overflow: hidden; min-height: 0; max-height: none; position: relative;
  height: calc(100% - (var(--tool-surface-gap, 8px) * 2));
}

.pr-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 5px 10px; background: #161b22; border-bottom: 1px solid #21262d;
  user-select: none; flex-wrap: wrap; gap: 4px;
}
.pr-title { color: #e6edf3; font-weight: 600; font-size: 13px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.pr-toolbar { display: flex; gap: 3px; align-items: center; flex-wrap: wrap; }

.pr-tab-group { display: flex; gap: 0; }
.pr-tab {
  background: #21262d; color: #8b949e; border: 1px solid #30363d;
  padding: 3px 10px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer; transition: all .15s;
}
.pr-tab:first-child { border-radius: 4px 0 0 4px; }
.pr-tab:last-child { border-radius: 0 4px 4px 0; }
.pr-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.pr-tab:hover:not(.active) { color: #c9d1d9; }

.pr-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.pr-close:hover { color: #f85149; }

.pr-body { flex: 1; min-height: 0; overflow: hidden; }
.pr-tab-content { display: none; height: 100%; min-width: 0; min-height: 0; }
.pr-tab-content.active { display: flex; flex-direction: row; min-width: 0; min-height: 0; }

.pr-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; }
.pr-sidebar { width: 250px; min-width: 200px; border-left: 1px solid #21262d; background: #161b22; overflow-y: auto; }

.pr-section { border-bottom: 1px solid #21262d; }
.pr-section-head {
  padding: 5px 8px; background: #0d1117; color: #e6edf3; font-weight: 600;
  font-size: 10px; font-family: "Segoe UI", sans-serif; text-transform: uppercase; letter-spacing: .5px;
}
.pr-info-body { padding: 4px 8px; }
.pr-info-row { display: flex; justify-content: space-between; padding: 1px 0; font-size: 10px; font-family: "Segoe UI", sans-serif; color: #8b949e; gap: 4px; }
.pr-info-row b { color: #c9d1d9; font-weight: 600; text-align: right; word-break: break-all; }
.pr-muted { color: #484f58; font-size: 10px; padding: 2px 0; font-family: "Segoe UI", sans-serif; }

/* Form */
.pr-form-row { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; padding: 4px 8px; }
.pr-form-row label { color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.pr-input {
  background: #0d1117; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 6px; font-family: "Courier New", monospace; font-size: 11px; min-width: 60px;
}
.pr-input:focus { border-color: #58a6ff; outline: none; }
.pr-input-sm { width: 80px; }
.pr-input-xs { width: 55px; }
.pr-select {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 2px 5px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
}
.pr-check { display: flex; align-items: center; gap: 3px; color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; }

.pr-btn {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 8px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
  transition: background .15s; white-space: nowrap;
}
.pr-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.pr-btn-primary { background: #238636; color: #fff; border-color: #2ea043; }
.pr-btn-primary:hover { background: #2ea043; }

/* Drop zone */
.pr-import-area { padding: 10px; }
.pr-drop-zone {
  border: 2px dashed #30363d; border-radius: 8px; padding: 20px;
  text-align: center; cursor: pointer; transition: all .2s;
}
.pr-drop-zone:hover, .pr-drag-over { border-color: #58a6ff; background: #58a6ff0a; }
.pr-drop-icon { font-size: 32px; margin-bottom: 6px; }
.pr-drop-title { color: #e6edf3; font-size: 12px; font-weight: 600; font-family: "Segoe UI", sans-serif; }
.pr-drop-sub { color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; margin: 6px 0; }
.pr-format-list { text-align: left; max-width: 400px; margin: 8px auto; }
.pr-format { color: #6e7681; font-size: 9px; font-family: "Segoe UI", sans-serif; padding: 2px 0; }
.pr-format b { color: #8b949e; }

/* Data preview */
.pr-data-preview { padding: 0 10px 10px; overflow: auto; max-height: 300px; }
.pr-data-table {
  width: 100%; border-collapse: collapse; font-size: 9px; font-family: "Courier New", monospace;
}
.pr-data-table th {
  background: #161b22; color: #8b949e; padding: 3px 6px; border: 1px solid #21262d;
  position: sticky; top: 0; text-align: left; font-family: "Segoe UI", sans-serif;
}
.pr-data-table td { padding: 2px 6px; border: 1px solid #21262d; color: #c9d1d9; }
.pr-data-table tr:hover td { background: #161b22; }

/* Heatmap */
.pr-heatmap-container { padding: 8px; display: flex; justify-content: center; flex: 1; }

/* Canvas */
.pr-canvas { background: #0d1117; border: 1px solid #21262d; border-radius: 4px; margin: 4px 8px; }

/* Table container */
.pr-table-container { padding: 4px 8px; overflow: auto; max-height: 250px; }

/* Std curve form */
.pr-std-form { padding: 8px; }

/* Code editor (BMG XML) */
.pr-code-editor {
  flex: 1; width: 100%; background: #0d1117; color: #58a6ff; border: none;
  padding: 8px 12px; font-family: "Courier New", monospace; font-size: 11px;
  resize: none; line-height: 1.5; tab-size: 4; min-height: 200px;
}
.pr-code-editor:focus { outline: none; }

/* Status */
.pr-statusbar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 3px 10px; background: #0d1117; border-top: 1px solid #21262d;
  font-size: 10px; font-family: "Courier New", monospace; color: #6e7681;
}
.pr-import-status { padding: 4px 10px; font-size: 10px; color: #8b949e; font-family: "Segoe UI", sans-serif; }
`;

  (function _injectCSS() {
    if (document.getElementById('pr-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'pr-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — UTILITIES & PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _xmlText(parent, selectors) {
    for (const sel of selectors.split(',')) {
      const el = parent.querySelector(sel.trim());
      if (el) return el.textContent.trim();
    }
    return null;
  }

  function _escXml(s) {
    return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _normalizeWellId(name, row, col) {
    if (name && /^[A-P]\d{1,2}$/i.test(name.trim())) return name.trim().toUpperCase();
    if (row && col) return `${row.toUpperCase()}${col}`;
    return name || '';
  }

  function _normalizeWellIdFromPos(pos) {
    const clean = pos.replace(/"/g, '').trim();
    if (/^[A-P]\d{1,2}$/i.test(clean)) return clean.toUpperCase();
    // Numeric well → convert (1-based, column-major for 96-well)
    const num = parseInt(clean);
    if (!isNaN(num) && num >= 1 && num <= 384) {
      const row = String.fromCharCode(65 + ((num - 1) % 8));
      const col = Math.floor((num - 1) / 8) + 1;
      return `${row}${col}`;
    }
    return clean.toUpperCase();
  }

  function _splitTSVLine(line) {
    return line.split('\t').map(f => f.trim().replace(/"/g, ''));
  }

  function _wellSort(a, b) {
    const ra = a.charAt(0), rb = b.charAt(0);
    if (ra !== rb) return ra.localeCompare(rb);
    return parseInt(a.slice(1)) - parseInt(b.slice(1));
  }

  /**
   * Expand well range shorthand: "A1-A12,B1,C1-C6" → ["A1","A2",...,"A12","B1","C1",...,"C6"]
   */
  function _expandWellRange(str) {
    const wells = [];
    for (const part of str.split(',')) {
      const p = part.trim();
      const rangeMatch = p.match(/^([A-P])(\d{1,2})\s*-\s*([A-P])(\d{1,2})$/i);
      if (rangeMatch) {
        const r1 = rangeMatch[1].toUpperCase().charCodeAt(0);
        const c1 = parseInt(rangeMatch[2]);
        const r2 = rangeMatch[3].toUpperCase().charCodeAt(0);
        const c2 = parseInt(rangeMatch[4]);
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            wells.push(`${String.fromCharCode(r)}${c}`);
          }
        }
      } else if (/^[A-P]\d{1,2}$/i.test(p)) {
        wells.push(p.toUpperCase());
      }
    }
    return wells.length > 0 ? wells : ['A1'];
  }

  function _downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain' });
    const link = document.createElement('a');
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus(`Descargado: ${filename} ✓`);
  }

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[PlateReader] ${msg}`);
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#pr-status');
    if (el) el.textContent = text;
  }

  function _absoluteUnits() {
    if (typeof AbsoluteUnitsCore !== 'undefined') return AbsoluteUnitsCore;
    if (typeof globalThis !== 'undefined' && globalThis.AbsoluteUnitsCore) return globalThis.AbsoluteUnitsCore;
    return null;
  }

  function _escHtml(value) {
    return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function _calibrationInputFromForm() {
    const core = _absoluteUnits();
    if (!core) throw new Error('AbsoluteUnitsCore is not loaded');
    const channel = _panel.querySelector('#pr-cal-channel').value;
    const mode = _panel.querySelector('#pr-cal-mode').value;
    const instrumentInput = _panel.querySelector('#pr-cal-instrument');
    const gainInput = _panel.querySelector('#pr-cal-gain');
    if (!instrumentInput.value.trim() && _currentData && _currentData.instrument) instrumentInput.value = _currentData.instrument;
    if (!gainInput.value && _currentData && _currentData.metadata && _currentData.metadata.gain) {
      gainInput.value = String(_currentData.metadata.gain);
    }
    const blank = _panel.querySelector('#pr-cal-blank').value.split(/[\s,;]+/).map(Number).filter(Number.isFinite);
    return {
      channel,
      points: core.parseTable(_panel.querySelector('#pr-cal-table').value, { mode }),
      blank,
      instrument: instrumentInput.value.trim(),
      gain: gainInput.value === '' ? '' : Number(gainInput.value),
      lot: _panel.querySelector('#pr-cal-lot').value.trim(),
      calibratedOn: _panel.querySelector('#pr-cal-date').value,
    };
  }

  function _renderCalibration(fit, plate) {
    const core = _absoluteUnits();
    const summary = _panel.querySelector('#pr-cal-summary');
    const provenance = _panel.querySelector('#pr-cal-provenance');
    const results = _panel.querySelector('#pr-cal-results');
    if (!summary || !fit) return;
    const factor = Number.isFinite(fit.factor) ? fit.factor.toExponential(4) : '—';
    const factorSe = Number.isFinite(fit.factorSe) ? fit.factorSe.toExponential(4) : '—';
    const r2 = Number.isFinite(fit.r2) ? fit.r2.toFixed(4) : '—';
    const codes = (fit.codes || []).join(', ') || 'ninguno';
    summary.innerHTML = `
      <div class="pr-info-row"><span>Factor</span><b>${factor} ${ _escHtml(fit.unit) }/a.u.</b></div>
      <div class="pr-info-row"><span>Error estándar</span><b>${factorSe}</b></div>
      <div class="pr-info-row"><span>R²</span><b>${r2}</b></div>
      <div class="pr-info-row"><span>Niveles lineales</span><b>${fit.n || 0}</b></div>
      <div class="pr-info-row"><span>Fiable</span><b>${fit.reliable ? 'sí' : 'no'}</b></div>
      <div class="pr-info-row"><span>Códigos</span><b>${_escHtml(codes)}</b></div>
    `;
    const record = core ? core.lockRecord(fit) : {};
    provenance.innerHTML = `<pre style="white-space:pre-wrap;font-size:9px;color:#c9d1d9;">${_escHtml(JSON.stringify(record, null, 2))}</pre>`;
    if (!results) return;
    if (!plate) {
      results.innerHTML = (fit.diagnostics || []).map(item => `<p class="pr-muted">${_escHtml(item.code)}: ${_escHtml(item.message)}</p>`).join('');
      return;
    }
    let html = '<table class="pr-data-table"><thead><tr><th>Pozo</th><th>a.u.</th><th>Absoluto</th><th>± SE</th><th>Códigos</th></tr></thead><tbody>';
    plate.wells.slice(0, 48).forEach(well => {
      const reading = well.fluorescence || well.absorbance;
      html += `<tr><td>${_escHtml(well.id)}</td><td>${reading && Number.isFinite(reading.raw) ? reading.raw.toFixed(3) : '—'}</td><td>${reading && Number.isFinite(reading.absolute) ? reading.absolute.toExponential(3) : '—'}</td><td>${reading && Number.isFinite(reading.se) ? reading.se.toExponential(3) : '—'}</td><td>${_escHtml((reading && reading.codes || []).join(' '))}</td></tr>`;
    });
    html += '</tbody></table>';
    results.innerHTML = html;
  }

  function fitCalibration(input) {
    const core = _absoluteUnits();
    if (!core) throw new Error('AbsoluteUnitsCore is not loaded');
    const fit = core.fitCalibrant(input);
    _calibrations[fit.channel] = fit;
    return fit;
  }

  function _fitAbsoluteCalibration() {
    try {
      const fit = fitCalibration(_calibrationInputFromForm());
      _renderCalibration(fit, null);
      _setStatus(`Calibración ${fit.channel}: ${fit.reliable ? 'fiable' : 'no fiable'} (${(fit.codes || []).join(', ') || 'sin códigos'})`);
      window.dispatchEvent(new CustomEvent('absolute-calibration-ready', {
        detail: { provenance: _absoluteUnits().lockRecord(fit), channel: fit.channel, reliable: fit.reliable },
      }));
    } catch (error) {
      _setStatus(`Calibración: ${error.message}`);
    }
  }

  function convertImported(fit, assay) {
    const core = _absoluteUnits();
    if (!core) throw new Error('AbsoluteUnitsCore is not loaded');
    if (!fit) throw new Error('No hay una calibración para este canal.');
    const channel = fit.channel;
    const wells = core.wellsFromReader(_currentData).map(well => (
      channel === 'absorbance'
        ? { id: well.id, absorbance: well.raw, series: well.series }
        : { id: well.id, fluorescence: well.raw, series: well.series }
    ));
    const spec = { wells, assay: assay || {} };
    if (channel === 'absorbance') spec.absorbance = fit;
    else spec.fluorescence = fit;
    return core.convertPlate(spec);
  }

  function _convertImportedPlate() {
    try {
      const channel = _panel.querySelector('#pr-cal-channel').value === 'absorbance' ? 'absorbance' : 'fluorescence';
      const fit = _calibrations[channel];
      if (!fit) throw new Error('Ajusta la calibración de este canal antes de convertir.');
      if (!_currentData) throw new Error('Importa una placa antes de convertir.');
      const gain = _panel.querySelector('#pr-cal-gain').value;
      const assay = {
        gain: gain === '' ? fit.gain : Number(gain),
        instrument: _panel.querySelector('#pr-cal-instrument').value.trim() || fit.instrument,
        assayedOn: _panel.querySelector('#pr-cal-date').value || fit.calibratedOn,
      };
      const plate = convertImported(fit, assay);
      _renderCalibration(fit, plate);
      _setStatus(`Placa convertida a ${fit.unit} (${plate.wells.length} pozos)`);
    } catch (error) {
      _setStatus(`Conversión: ${error.message}`);
    }
  }

  function show()     { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide()     { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle()   { isVisible() ? hide() : show(); }

  // ── Public API ──────────────────────────────────────────────

  function applyAtlasHandoff(context = {}) {
    _atlasHandoff = context && typeof context === 'object' ? context : null;
    show();
    const body = _panel?.querySelector('.pr-body');
    if (!body || !_atlasHandoff) return true;
    let banner = _panel.querySelector('#pr-atlas-handoff');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'pr-atlas-handoff';
      banner.style.cssText = 'margin:8px 12px 0;padding:10px 12px;border:1px solid rgba(88,166,255,.35);border-radius:8px;background:#111827;color:#dbeafe;font-size:12px;line-height:1.45;';
      body.prepend(banner);
    }
    const disease = _atlasHandoff.disease || 'indicación';
    const target = _atlasHandoff.target || _atlasHandoff.targetName || 'target';
    const readout = _atlasHandoff.biomarker || 'readout pendiente';
    banner.innerHTML = `<strong style="display:block;margin-bottom:4px;color:#9ecbff;">Caso Atlas Translacional</strong>Importa el dataset que tensiona <em>${disease}</em> / <em>${target}</em> con readout <em>${readout}</em>.`;
    return true;
  }

  return {
    // Panel
    show, hide, isVisible, toggle, applyAtlasHandoff,

    // BMG LABTECH
    parseBMGXml,
    generateBMGProtocol,

    // TECAN
    parseTecanCSV,

    // Applied Biosystems qPCR
    parseEDSAmplification,
    parseEDSResults,
    parseMeltCurve,

    // Absolute units
    fitCalibration,
    convertImported,
    get calibrations() { return _calibrations; },

    // Analysis
    calculateCt,
    deltaDeltaCt,
    amplificationEfficiency,
    calculateTm,

    // Rendering
    renderPlateHeatmap,
    renderChart,

    // Data
    get currentData() { return _currentData; },
    get currentDataType() { return _currentDataType; },
    get ctResults() { return _ctResults; },
    get ddCtResults() { return _ddCtResults; },

    // Constants
    LABWARE_COLORS: { viridis: 'viridis', hot: 'hot', cool: 'cool', rdylgn: 'rdylgn' },
  };
})();
