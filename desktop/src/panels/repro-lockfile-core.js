/* Design lockfile.
   Canonicalizes a compiled design and the resolved inputs that affect a
   build, then hashes that payload with SHA-256. The same inputs produce
   the same build signature, including when object keys arrive in a
   different order. check() compares a later snapshot with the lock and
   names the input that drifted. It does not rerun a simulation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ReproLockfileCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const FORMAT = 'synbio.lock';
  const loaded = new Map();

  const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function rotr(n, x) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256(message) {
    const bytes = new TextEncoder().encode(String(message));
    const bitLen = bytes.length * 8;
    const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    const lengthAt = padded.length - 8;
    view.setUint32(lengthAt, Math.floor(bitLen / 0x100000000));
    view.setUint32(lengthAt + 4, bitLen >>> 0);

    let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    const w = new Uint32Array(64);

    for (let offset = 0; offset < padded.length; offset += 64) {
      for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
        const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (let i = 0; i < 64; i++) {
        const s1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0;
        const s0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (s0 + maj) >>> 0;
        h = g; g = f; f = e;
        e = (d + temp1) >>> 0;
        d = c; c = b; b = a;
        a = (temp1 + temp2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }
    return [h0, h1, h2, h3, h4, h5, h6, h7].map((word) => word.toString(16).padStart(8, '0')).join('');
  }

  function text(value) {
    return String(value ?? '').trim();
  }

  function canonicalize(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
    const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(',')}}`;
  }

  function loadModule(file, globalName) {
    if (typeof require === 'function') {
      if (loaded.has(file)) return loaded.get(file);
      try {
        const mod = require(`./${file}`);
        loaded.set(file, mod);
        return mod;
      } catch (_) { /* classic browser script */ }
    }
    if (typeof globalThis !== 'undefined' && globalThis[globalName]) return globalThis[globalName];
    return null;
  }

  function versionOf(file, globalName, field) {
    const mod = loadModule(file, globalName);
    const value = mod && mod[field || 'VERSION'];
    return value == null || value === '' ? 'unknown' : String(value);
  }

  function liveVersions() {
    return {
      hostCircuit: versionOf('host-circuit-core.js', 'HostCircuitCore'),
      simEngine: versionOf('sim-engine.js', 'SimEngine'),
      stochasticEngine: versionOf('stochastic-engine.js', 'StochasticEngine'),
      databaseClient: versionOf('bio-databases.js', 'BioDatabases'),
      databaseCatalog: versionOf('bio-databases.js', 'BioDatabases', 'CATALOG_VERSION'),
    };
  }

  function chosen(value, fallback) {
    return value == null || value === '' ? fallback : String(value);
  }

  function fixedSeed(value) {
    if (value === null || value === undefined) return null;
    const token = text(value).toLowerCase();
    if (token === '' || token === 'none' || token === 'auto' || token === 'null') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function isStochastic(algorithm) {
    return /^(gillespie|tau-leaping|tau-leaping-sbml|ssa)$/i.test(text(algorithm));
  }

  function plain(value) {
    if (Array.isArray(value)) {
      return value.map((item) => (item && typeof item === 'object' ? plain(item) : item));
    }
    if (!value || typeof value !== 'object') return {};
    const out = {};
    for (const key of Object.keys(value)) {
      const item = value[key];
      if (item === undefined || typeof item === 'function') continue;
      out[key] = item && typeof item === 'object' ? plain(item) : item;
    }
    return out;
  }

  function sequenceHash(sequence) {
    return sha256(text(sequence).replace(/\s+/g, '').toUpperCase());
  }

  function designHash(design) {
    if (design == null) return sha256('');
    if (typeof design === 'string') return sha256(design);
    return sha256(canonicalize(design));
  }

  function lineOf(value) {
    return Number.isInteger(value) ? value : null;
  }

  function buildPayload(input) {
    const source = input || {};
    const live = liveVersions();
    const sim = source.simulation || {};
    const records = (Array.isArray(source.records) ? source.records : []).map((record) => {
      const row = {
        element: text(record.element || record.id || record.accession || 'record'),
        accession: text(record.accession),
        version: text(record.version),
        source: text(record.source),
      };
      if (record.sequence != null) row.sequenceHash = sequenceHash(record.sequence);
      else if (record.sequenceHash) row.sequenceHash = text(record.sequenceHash);
      return row;
    }).sort((a, b) => `${a.element}\0${a.accession}`.localeCompare(`${b.element}\0${b.accession}`));
    const sequences = (Array.isArray(source.sequences) ? source.sequences : []).map((sequence) => ({
      id: text(sequence.id || sequence.element || 'sequence'),
      sequenceHash: sequence.sequence != null ? sequenceHash(sequence.sequence) : text(sequence.sequenceHash),
    })).sort((a, b) => a.id.localeCompare(b.id));
    const payload = {
      designHash: designHash(source.design),
      hostCircuit: chosen(source.hostCircuit, live.hostCircuit),
      simulation: {
        algorithm: text(sim.algorithm || 'unspecified'),
        seed: fixedSeed(sim.seed),
        simEngine: chosen(sim.simEngine, live.simEngine),
        stochasticEngine: chosen(sim.stochasticEngine, live.stochasticEngine),
        parameters: plain(sim.parameters),
      },
      databases: {
        client: chosen(source.databaseClient, live.databaseClient),
        catalog: chosen(source.databaseCatalog, live.databaseCatalog),
      },
      records,
      sequences,
    };
    const parts = partsOf(source);
    if (parts) payload.parts = parts;
    const screen = screenToken(source);
    if (screen) payload.screen = screen;
    const partition = partitionToken(source);
    if (partition) payload.partition = partition;
    const plateAudit = plateAuditToken(source);
    if (plateAudit) payload.plateAudit = plateAudit;
    const fragScreen = fragScreenToken(source);
    if (fragScreen) payload.fragScreen = fragScreen;
    const evoBudget = evoBudgetToken(source);
    if (evoBudget) payload.evoBudget = evoBudget;
    const coverage = coverageToken(source);
    if (coverage) payload.coverage = coverage;
    const calibration = calibrationOf(source);
    if (calibration) payload.calibration = calibration;
    return payload;
  }

  function calibrationOf(source) {
    const raw = source && source.calibration;
    if (!raw || typeof raw !== 'object') return null;
    const num = (value) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    };
    const gain = raw.gain == null || raw.gain === ''
      ? ''
      : (Number.isFinite(Number(raw.gain)) ? Number(raw.gain) : text(raw.gain));
    return {
      channel: text(raw.channel),
      unit: text(raw.unit),
      instrument: text(raw.instrument),
      gain,
      lot: text(raw.lot),
      calibratedOn: text(raw.calibratedOn || raw.date),
      factor: num(raw.factor),
      factorSe: num(raw.factorSe),
      slope: num(raw.slope),
      intercept: num(raw.intercept),
      r2: num(raw.r2),
      reliable: raw.reliable === true || raw.reliable === 'true',
    };
  }

  function calibrationDrift(locked, current) {
    if (!locked || !current) return null;
    const fields = ['channel', 'unit', 'instrument', 'gain', 'lot', 'calibratedOn', 'factor', 'factorSe', 'slope', 'intercept', 'r2', 'reliable'];
    for (const field of fields) {
      const left = locked[field];
      const right = current[field];
      if (typeof left === 'number' || typeof right === 'number') {
        const a = Number(left);
        const b = Number(right);
        if (Number.isFinite(a) && Number.isFinite(b)) {
          const scale = Math.max(Math.abs(a), Math.abs(b), 1);
          if (Math.abs(a - b) > 1e-9 * scale) return field;
          continue;
        }
      }
      if (String(left ?? '') !== String(right ?? '')) return field;
    }
    return null;
  }

  function screenToken(source) {
    if (!source || source.screen == null || source.screen === '') return null;
    if (typeof source.screen === 'string') return text(source.screen);
    const mod = loadModule('assembly-screening-core.js', 'AssemblyScreeningCore');
    if (mod && typeof mod.versionToken === 'function') return mod.versionToken(source.screen);
    return null;
  }

  function partitionToken(source) {
    if (!source || source.partition == null || source.partition === '') return null;
    if (typeof source.partition === 'string') return text(source.partition);
    const mod = loadModule('synthesis-partition-core.js', 'SynthesisPartitionCore');
    if (mod && typeof mod.versionToken === 'function') return mod.versionToken(source.partition);
    return null;
  }

  function plateAuditToken(source) {
    if (!source || source.plateAudit == null || source.plateAudit === '') return null;
    if (typeof source.plateAudit === 'string') return text(source.plateAudit);
    const mod = loadModule('plate-doe-audit-core.js', 'PlateDOEAuditCore');
    if (mod && typeof mod.versionToken === 'function') return mod.versionToken(source.plateAudit);
    return null;
  }

  function fragScreenToken(source) {
    if (!source || source.fragScreen == null || source.fragScreen === '') return null;
    if (typeof source.fragScreen === 'string') return text(source.fragScreen);
    const mod = loadModule('fragment-biosafety-screen-core.js', 'FragmentBiosafetyScreen');
    if (mod && typeof mod.versionToken === 'function') return mod.versionToken(source.fragScreen);
    return null;
  }

  function evoBudgetToken(source) {
    if (!source || source.evoBudget == null || source.evoBudget === '') return null;
    if (typeof source.evoBudget === 'string') return text(source.evoBudget);
    const mod = loadModule('evo-stability-core.js', 'EvoStabilityCore');
    if (mod && typeof mod.versionToken === 'function') return mod.versionToken(source.evoBudget);
    if (source.evoBudget.versionToken) return text(source.evoBudget.versionToken);
    return null;
  }

  function coverageToken(source) {
    if (!source || source.coverage == null || source.coverage === '') return null;
    if (typeof source.coverage === 'string') return text(source.coverage);
    if (source.coverage.seal) return text(source.coverage.seal);
    const mod = loadModule('diagnostic-coverage-core.js', 'DiagnosticCoverageCore');
    if (mod && typeof mod.seal === 'function') return mod.seal(source.coverage);
    return null;
  }

  function partsOf(source) {
    const raw = Array.isArray(source && source.parts)
      ? source.parts
      : (source && source.design && Array.isArray(source.design.parts) ? source.design.parts : null);
    if (!raw || !raw.length) return null;
    return raw.map((part) => ({
      id: text(part.id || part.displayId || part.name || 'part'),
      role: text(part.role || part.type || ''),
      sequenceHash: part.sequence != null ? sequenceHash(part.sequence) : text(part.sequenceHash || ''),
    })).sort((a, b) => a.id.localeCompare(b.id));
  }

  function createLock(input) {
    const payload = buildPayload(input);
    return {
      format: FORMAT,
      lockVersion: VERSION,
      signature: sha256(canonicalize(payload)),
      payload,
    };
  }

  function diagnostic(code, severity, element, line, message) {
    return { code, severity, element, line: lineOf(line), message };
  }

  function recordMatch(records, record) {
    const list = Array.isArray(records) ? records : [];
    return list.find((item) => item.element === record.element)
      || list.find((item) => item.accession && item.accession === record.accession)
      || null;
  }

  function check(lock, current) {
    const diagnostics = [];
    if (!lock || lock.format !== FORMAT || !lock.payload) {
      diagnostics.push(diagnostic('E-REPRO', 'error', 'lock', null, 'synbio.lock is missing a payload.'));
      return { diagnostics, match: false };
    }
    const locked = lock.payload;
    const expected = sha256(canonicalize(locked));
    if (lock.signature !== expected) {
      diagnostics.push(diagnostic('E-REPRO', 'error', 'lock', null, 'The stored build signature does not match the lock payload.'));
    }

    const now = current || {};
    const live = liveVersions();
    const simNow = now.simulation || {};
    const simWas = locked.simulation || {};
    const simEngine = chosen(simNow.simEngine, live.simEngine);
    const stochasticEngine = chosen(simNow.stochasticEngine, live.stochasticEngine);
    if (String(simWas.simEngine) !== simEngine) {
      diagnostics.push(diagnostic(
        'E-REPRO', 'error', 'sim-engine', simNow.line,
        `Simulation engine version changed from sim-engine@${simWas.simEngine} to sim-engine@${simEngine}.`,
      ));
    }
    if (String(simWas.stochasticEngine) !== stochasticEngine) {
      diagnostics.push(diagnostic(
        'E-REPRO', 'error', 'stochastic-engine', simNow.line,
        `Stochastic engine version changed from stochastic-engine@${simWas.stochasticEngine} to stochastic-engine@${stochasticEngine}.`,
      ));
    }

    const hostNow = chosen(now.hostCircuit, live.hostCircuit);
    if (String(locked.hostCircuit) !== hostNow) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'host-circuit', now.hostLine,
        `host-circuit-core version changed from ${locked.hostCircuit} to ${hostNow}.`,
      ));
    }
    const clientNow = chosen(now.databaseClient, live.databaseClient);
    const catalogNow = chosen(now.databaseCatalog, live.databaseCatalog);
    const databases = locked.databases || {};
    if (String(databases.client) !== clientNow || String(databases.catalog) !== catalogNow) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'bio-databases', now.databaseLine,
        `bio-databases version changed from client ${databases.client} / catalog ${databases.catalog} to client ${clientNow} / catalog ${catalogNow}.`,
      ));
    }

    const algorithm = simNow.algorithm != null && simNow.algorithm !== '' ? simNow.algorithm : simWas.algorithm;
    if (text(simNow.algorithm) && text(simWas.algorithm) && text(simNow.algorithm) !== text(simWas.algorithm)) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'algorithm', simNow.line,
        `Simulation algorithm changed from ${simWas.algorithm} to ${simNow.algorithm}.`,
      ));
    }
    const seed = Object.prototype.hasOwnProperty.call(simNow, 'seed') ? fixedSeed(simNow.seed) : fixedSeed(simWas.seed);
    if (isStochastic(algorithm) && seed === null) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'seed', simNow.seedLine || simNow.line,
        'Stochastic simulation has no fixed seed.',
      ));
    } else if (isStochastic(algorithm) && fixedSeed(simWas.seed) !== null && seed !== fixedSeed(simWas.seed)) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'seed', simNow.seedLine || simNow.line,
        `Stochastic seed changed from ${simWas.seed} to ${seed}.`,
      ));
    }

    if (simNow.parameters) {
      if (canonicalize(plain(simNow.parameters)) !== canonicalize(simWas.parameters || {})) {
        diagnostics.push(diagnostic(
          'W-REPRO', 'warning', 'parameters', simNow.line,
          'Simulation parameters differ from the lock.',
        ));
      }
    }
    if (now.design !== undefined && designHash(now.design) !== locked.designHash) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'design', now.designLine,
        'Compiled design differs from the locked hash.',
      ));
    }
    const nowScreen = screenToken(now);
    if (locked.screen && nowScreen && locked.screen !== nowScreen) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'screen', now.screenLine,
        `Assembly screening plan changed from ${locked.screen} to ${nowScreen}.`,
      ));
    }
    const nowPartition = partitionToken(now);
    if (locked.partition && nowPartition && locked.partition !== nowPartition) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'partition', now.partitionLine,
        `Synthesis partition changed from ${locked.partition} to ${nowPartition}.`,
      ));
    }
    const nowPlateAudit = plateAuditToken(now);
    if (locked.plateAudit && nowPlateAudit && locked.plateAudit !== nowPlateAudit) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'plate-audit', now.plateAuditLine,
        `Plate audit changed from ${locked.plateAudit} to ${nowPlateAudit}.`,
      ));
    }
    const nowFragScreen = fragScreenToken(now);
    if (locked.fragScreen && nowFragScreen && locked.fragScreen !== nowFragScreen) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'frag-screen', now.fragScreenLine,
        `Fragment screen changed from ${locked.fragScreen} to ${nowFragScreen}.`,
      ));
    }
    const nowEvoBudget = evoBudgetToken(now);
    if (locked.evoBudget && nowEvoBudget && locked.evoBudget !== nowEvoBudget) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'evo-budget', now.evoBudgetLine,
        `Evolutionary budget changed from ${locked.evoBudget} to ${nowEvoBudget}.`,
      ));
    }
    const nowCoverage = coverageToken(now);
    if (locked.coverage && nowCoverage && locked.coverage !== nowCoverage) {
      diagnostics.push(diagnostic(
        'W-REPRO', 'warning', 'coverage', now.coverageLine,
        `Diagnostic coverage changed from ${locked.coverage} to ${nowCoverage}.`,
      ));
    }
    if (now.calibration) {
      const currentCal = calibrationOf(now);
      if (!locked.calibration) {
        diagnostics.push(diagnostic(
          'W-REPRO', 'warning', 'calibration', now.calibrationLine,
          'Calibration is not in the lock.',
        ));
      } else {
        const field = calibrationDrift(locked.calibration, currentCal);
        if (field) {
          diagnostics.push(diagnostic(
            'W-REPRO', 'warning', 'calibration', now.calibrationLine,
            `Calibration ${field} differs from the lock.`,
          ));
        }
      }
    }

    if (Array.isArray(now.records)) {
      for (const record of now.records) {
        const element = text(record.element || record.id || record.accession || 'record');
        const accession = text(record.accession);
        const version = text(record.version);
        const prev = recordMatch(locked.records, { element, accession });
        if (!prev) {
          diagnostics.push(diagnostic('W-REPRO', 'warning', element, record.line, `Accession ${accession} is not in the lock.`));
        } else if (prev.accession !== accession || prev.version !== version) {
          const message = prev.accession === accession
            ? `Accession ${accession} was updated from version ${prev.version} to version ${version}.`
            : `Accession ${element} was updated from ${prev.accession} version ${prev.version} to ${accession} version ${version}.`;
          diagnostics.push(diagnostic('W-REPRO', 'warning', element, record.line, message));
        }
        if (prev && record.sequence != null) {
          const hash = sequenceHash(record.sequence);
          if (prev.sequenceHash && prev.sequenceHash !== hash) {
            diagnostics.push(diagnostic(
              'W-REPRO', 'warning', element, record.line,
              `Sequence ${element} differs from the locked hash.`,
            ));
          }
        }
      }
    }

    if (Array.isArray(now.sequences)) {
      for (const sequence of now.sequences) {
        const id = text(sequence.id || sequence.element || 'sequence');
        const prev = (locked.sequences || []).find((item) => item.id === id);
        const hash = sequence.sequence != null ? sequenceHash(sequence.sequence) : text(sequence.sequenceHash);
        if (!prev) {
          diagnostics.push(diagnostic('W-REPRO', 'warning', id, sequence.line, `Sequence ${id} is not in the lock.`));
        } else if (prev.sequenceHash !== hash) {
          diagnostics.push(diagnostic('W-REPRO', 'warning', id, sequence.line, `Sequence ${id} differs from the locked hash.`));
        }
      }
    }

    return { diagnostics, match: diagnostics.length === 0, signature: expected };
  }

  function extractObject(text, start) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
    return null;
  }

  function markerAt(code) {
    const match = String(code || '').match(/(^|\n)[ \t]*synbio\.lock[ \t]*(?:\r?\n|$)/);
    if (!match) return null;
    const start = match.index + (match[1] ? match[1].length : 0);
    const line = String(code || '').slice(0, start).split(/\n/).length;
    return { index: start, line };
  }

  function parseEmbeddedLock(code) {
    const text = String(code || '');
    const marker = markerAt(text);
    if (marker) {
      const brace = text.indexOf('{', marker.index);
      if (brace < 0) return null;
      const json = extractObject(text, brace);
      if (!json) return null;
      try {
        const parsed = JSON.parse(json);
        return parsed && parsed.format === FORMAT ? parsed : null;
      } catch (_) {
        return null;
      }
    }
    const trimmed = text.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && parsed.format === FORMAT ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function environmentFromSource(code) {
    const lines = String(code || '').split(/\n/);
    const records = [];
    const sequences = [];
    let sawRecord = false;
    let sawSequence = false;
    const simulation = {};
    let sawSimulation = false;
    const out = {};
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*synbio\.lock\s*$/.test(line)) break;
      const sequence = line.match(/^\s*sequence\s+(\S+)\s+([A-Za-z*]+)\s*$/i);
      const accession = line.match(/^\s*accession\s+(\S+)\s+(\S+)\s+(\S+)\s*$/i);
      const simulate = line.match(/^\s*simulate\s+(\S+)(?:\s+seed\s+(\S+))?\s*$/i);
      const parameter = line.match(/^\s*parameter\s+(\S+)\s+(\S+)\s*$/i);
      const version = line.match(/^\s*(sim_engine|stochastic_engine|host_circuit|database_client|database_catalog)\s+(\S+)\s*$/i);
      const screen = line.match(/^\s*screen\s+(assembly-screen@\S+)\s*$/i);
      const partition = line.match(/^\s*partition\s+(synth-partition@\S+)\s*$/i);
      const plateAudit = line.match(/^\s*plate_audit\s+(plate-audit@\S+)\s*$/i);
      const fragScreen = line.match(/^\s*frag_screen\s+(fragment-screen@\S+)\s*$/i);
      const evoBudget = line.match(/^\s*evo_budget\s+(evo-budget@\S+)\s*$/i);
      const coverageLine = line.match(/^\s*coverage\s+(coverage@\S+)\s*$/i);
      const calibrationLine = line.match(/^\s*calibration\s+(\S+)\s+(\S+)\s*$/i);
      if (sequence) {
        sawSequence = true;
        sequences.push({ id: sequence[1], sequence: sequence[2], line: i + 1 });
      } else if (accession) {
        sawRecord = true;
        records.push({ element: accession[1], accession: accession[2], version: accession[3], line: i + 1 });
      } else if (simulate) {
        sawSimulation = true;
        simulation.algorithm = simulate[1];
        simulation.seed = simulate[2] === undefined ? null : simulate[2];
        simulation.seedLine = i + 1;
        simulation.line = i + 1;
      } else if (parameter) {
        sawSimulation = true;
        const parsed = Number(parameter[2]);
        simulation.parameters = simulation.parameters || {};
        simulation.parameters[parameter[1]] = Number.isFinite(parsed) ? parsed : parameter[2];
        simulation.line = simulation.line || i + 1;
      } else if (screen) {
        out.screen = screen[1];
        out.screenLine = i + 1;
      } else if (partition) {
        out.partition = partition[1];
        out.partitionLine = i + 1;
      } else if (plateAudit) {
        out.plateAudit = plateAudit[1];
        out.plateAuditLine = i + 1;
      } else if (fragScreen) {
        out.fragScreen = fragScreen[1];
        out.fragScreenLine = i + 1;
      } else if (evoBudget) {
        out.evoBudget = evoBudget[1];
        out.evoBudgetLine = i + 1;
      } else if (coverageLine) {
        out.coverage = coverageLine[1];
        out.coverageLine = i + 1;
      } else if (calibrationLine) {
        out.calibration = out.calibration || {};
        const field = calibrationLine[1];
        const rawValue = calibrationLine[2];
        if (field === 'date') out.calibration.calibratedOn = rawValue;
        else if (field === 'reliable') out.calibration.reliable = rawValue === 'true';
        else if (/^(gain|factor|factorSe|slope|intercept|r2)$/.test(field) && Number.isFinite(Number(rawValue))) {
          out.calibration[field] = Number(rawValue);
        } else out.calibration[field] = rawValue;
        out.calibrationLine = out.calibrationLine || i + 1;
      } else if (version) {
        const value = version[2];
        if (version[1] === 'sim_engine') {
          simulation.simEngine = value;
          simulation.line = i + 1;
          sawSimulation = true;
        } else if (version[1] === 'stochastic_engine') {
          simulation.stochasticEngine = value;
          simulation.line = simulation.line || i + 1;
          sawSimulation = true;
        } else if (version[1] === 'host_circuit') {
          out.hostCircuit = value;
          out.hostLine = i + 1;
        } else if (version[1] === 'database_client') {
          out.databaseClient = value;
          out.databaseLine = i + 1;
        } else {
          out.databaseCatalog = value;
          out.databaseLine = out.databaseLine || i + 1;
        }
      }
    }
    if (sawSimulation) out.simulation = simulation;
    if (sawRecord) out.records = records;
    if (sawSequence) out.sequences = sequences;
    return out;
  }

  function valueText(value) {
    if (value === null || value === undefined || value === '') return 'none';
    return String(value);
  }

  function diffLine(section, element, message) {
    return { section, element, text: message };
  }

  function diffLock(lock, current) {
    const lines = [];
    if (!lock || !lock.payload) return { changed: false, lines, text: '' };
    const locked = lock.payload;
    const now = current || {};
    const lockedParts = Array.isArray(locked.parts) ? locked.parts : null;
    const currentParts = partsOf(now);
    if (lockedParts && currentParts) {
      const before = new Map(lockedParts.map((part) => [part.id, part]));
      const after = new Map(currentParts.map((part) => [part.id, part]));
      for (const [id, part] of after) {
        const prev = before.get(id);
        if (!prev) {
          lines.push(diffLine('part', id, `Part ${id}: added${part.role ? `, role ${part.role}` : ''}.`));
        } else {
          if ((prev.role || '') !== (part.role || '')) {
            lines.push(diffLine('part', id, `Part ${id}: role ${valueText(prev.role)} -> ${valueText(part.role)}.`));
          }
          if ((prev.sequenceHash || '') !== (part.sequenceHash || '')) {
            lines.push(diffLine('part', id, `Part ${id}: sequence differs from the lock.`));
          }
        }
      }
      for (const id of before.keys()) {
        if (!after.has(id)) lines.push(diffLine('part', id, `Part ${id}: removed.`));
      }
    }

    if (Array.isArray(now.sequences)) {
      const before = new Map((locked.sequences || []).map((sequence) => [sequence.id, sequence]));
      const after = new Map(now.sequences.map((sequence) => [text(sequence.id || sequence.element || 'sequence'), {
        sequenceHash: sequence.sequence != null ? sequenceHash(sequence.sequence) : text(sequence.sequenceHash),
      }]));
      const noted = new Set(lines.filter((line) => line.text.includes('sequence differs')).map((line) => line.element));
      for (const [id, sequence] of after) {
        const prev = before.get(id);
        if (!prev) {
          const listed = currentParts && currentParts.some((part) => part.id === id);
          if (!listed) lines.push(diffLine('part', id, `Part ${id}: added.`));
        } else if (prev.sequenceHash !== sequence.sequenceHash && !noted.has(id)) {
          lines.push(diffLine('part', id, `Part ${id}: sequence differs from the lock.`));
        }
      }
      if (!currentParts) {
        for (const id of before.keys()) {
          if (!after.has(id)) lines.push(diffLine('part', id, `Part ${id}: removed.`));
        }
      }
    }

    if (Array.isArray(now.records)) {
      for (const record of now.records) {
        const element = text(record.element || record.id || record.accession || 'record');
        const accession = text(record.accession);
        const version = text(record.version);
        const prev = recordMatch(locked.records, { element, accession });
        if (!prev) {
          lines.push(diffLine('input', element, `Accession ${accession || element}: added.`));
        } else if (prev.accession !== accession || prev.version !== version) {
          lines.push(diffLine('input', element, `Accession ${prev.accession}: version ${prev.version} -> ${accession} version ${version}.`));
        }
      }
    }

    const simNow = now.simulation || {};
    const simWas = locked.simulation || {};
    if (simNow.parameters) {
      const before = simWas.parameters || {};
      const after = plain(simNow.parameters);
      const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
      for (const key of keys) {
        if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
        const message = before[key] === undefined
          ? `Parameter ${key}: added ${valueText(after[key])}.`
          : after[key] === undefined
            ? `Parameter ${key}: removed.`
            : `Parameter ${key}: ${valueText(before[key])} -> ${valueText(after[key])}.`;
        lines.push(diffLine('parameter', key, message));
      }
    }
    if (text(simNow.algorithm) && text(simWas.algorithm) && text(simNow.algorithm) !== text(simWas.algorithm)) {
      lines.push(diffLine('input', 'algorithm', `Input algorithm: ${simWas.algorithm} -> ${simNow.algorithm}.`));
    }
    if (Object.prototype.hasOwnProperty.call(simNow, 'seed') && fixedSeed(simWas.seed) !== fixedSeed(simNow.seed)) {
      lines.push(diffLine('input', 'seed', `Input seed: ${valueText(fixedSeed(simWas.seed))} -> ${valueText(fixedSeed(simNow.seed))}.`));
    }
    if (simNow.simEngine != null && simNow.simEngine !== '' && String(simWas.simEngine) !== String(simNow.simEngine)) {
      lines.push(diffLine('input', 'sim-engine', `Input sim-engine: ${simWas.simEngine} -> ${simNow.simEngine}.`));
    }
    if (simNow.stochasticEngine != null && simNow.stochasticEngine !== '' && String(simWas.stochasticEngine) !== String(simNow.stochasticEngine)) {
      lines.push(diffLine('input', 'stochastic-engine', `Input stochastic-engine: ${simWas.stochasticEngine} -> ${simNow.stochasticEngine}.`));
    }
    if (now.hostCircuit != null && now.hostCircuit !== '' && String(locked.hostCircuit) !== String(now.hostCircuit)) {
      lines.push(diffLine('input', 'host-circuit', `Input host-circuit: ${locked.hostCircuit} -> ${now.hostCircuit}.`));
    }
    const databases = locked.databases || {};
    if (now.databaseClient != null && now.databaseClient !== '' && String(databases.client) !== String(now.databaseClient)) {
      lines.push(diffLine('input', 'bio-databases', `Input bio-databases client: ${databases.client} -> ${now.databaseClient}.`));
    }
    if (now.databaseCatalog != null && now.databaseCatalog !== '' && String(databases.catalog) !== String(now.databaseCatalog)) {
      lines.push(diffLine('input', 'bio-databases', `Input bio-databases catalog: ${databases.catalog} -> ${now.databaseCatalog}.`));
    }
    const lockedScreen = locked.screen || null;
    const currentScreen = screenToken(now);
    if (lockedScreen && currentScreen && lockedScreen !== currentScreen) {
      lines.push(diffLine('input', 'screen', `Assembly screening plan: ${lockedScreen} -> ${currentScreen}.`));
    }
    const lockedPartition = locked.partition || null;
    const currentPartition = partitionToken(now);
    if (lockedPartition && currentPartition && lockedPartition !== currentPartition) {
      lines.push(diffLine('input', 'partition', `Synthesis partition: ${lockedPartition} -> ${currentPartition}.`));
    }
    const lockedPlateAudit = locked.plateAudit || null;
    const currentPlateAudit = plateAuditToken(now);
    if (lockedPlateAudit && currentPlateAudit && lockedPlateAudit !== currentPlateAudit) {
      lines.push(diffLine('input', 'plate-audit', `Plate audit: ${lockedPlateAudit} -> ${currentPlateAudit}.`));
    }
    const lockedFragScreen = locked.fragScreen || null;
    const currentFragScreen = fragScreenToken(now);
    if (lockedFragScreen && currentFragScreen && lockedFragScreen !== currentFragScreen) {
      lines.push(diffLine('input', 'frag-screen', `Fragment screen: ${lockedFragScreen} -> ${currentFragScreen}.`));
    }
    const lockedEvoBudget = locked.evoBudget || null;
    const currentEvoBudget = evoBudgetToken(now);
    if (lockedEvoBudget && currentEvoBudget && lockedEvoBudget !== currentEvoBudget) {
      lines.push(diffLine('input', 'evo-budget', `Evolutionary budget: ${lockedEvoBudget} -> ${currentEvoBudget}.`));
    }
    const lockedCoverage = locked.coverage || null;
    const currentCoverage = coverageToken(now);
    if (lockedCoverage && currentCoverage && lockedCoverage !== currentCoverage) {
      lines.push(diffLine('input', 'coverage', `Diagnostic coverage: ${lockedCoverage} -> ${currentCoverage}.`));
    }
    if (now.calibration && locked.calibration) {
      const currentCal = calibrationOf(now);
      const field = calibrationDrift(locked.calibration, currentCal);
      if (field) {
        lines.push(diffLine('input', 'calibration', `Calibration ${field}: ${valueText(locked.calibration[field])} -> ${valueText(currentCal[field])}.`));
      }
    }
    if (now.design !== undefined && designHash(now.design) !== locked.designHash) {
      const namedSequence = lines.some((line) => line.section === 'part' && line.text.includes('sequence'));
      if (!namedSequence) lines.push(diffLine('part', 'design', 'Compiled design differs from the locked hash.'));
    }
    return { changed: lines.length > 0, lines, text: lines.map((line) => line.text).join('\n') };
  }

  function reviewExport(input) {
    const format = text(input && input.format) === 'genbank' ? 'genbank' : 'sbol';
    const lock = input && input.lock;
    if (!lock) {
      return {
        format,
        status: 'unlocked',
        proceed: true,
        diagnostics: [],
        diff: { changed: false, lines: [], text: '' },
        summary: 'No synbio.lock was provided. The export was not compared with a lock.',
      };
    }
    const report = check(lock, input.current);
    const diff = diffLock(lock, input.current);
    const blocked = report.diagnostics.some((item) => item.code === 'E-REPRO');
    const warned = report.diagnostics.some((item) => item.code === 'W-REPRO') || diff.changed;
    let summary = 'Export matches the lock.';
    if (blocked) summary = 'Export withheld. The lock reports E-REPRO.';
    else if (warned) summary = 'Export can be written. The lock reports a difference.';
    return {
      format,
      status: blocked ? 'blocked' : warned ? 'warning' : 'match',
      proceed: !blocked,
      diagnostics: report.diagnostics,
      diff,
      summary,
    };
  }

  function reviewNotes(review) {
    const rows = [];
    if (!review.proceed) rows.push(review.summary);
    (review.diagnostics || []).forEach((item) => {
      if (!review.proceed || item.code === 'E-REPRO' || item.code === 'W-REPRO') {
        rows.push(`${item.code} ${item.element}: ${item.message}`);
      }
    });
    if (review.diff && review.diff.lines.length) review.diff.lines.forEach((line) => rows.push(line.text));
    else if (review.proceed && review.status === 'match') rows.push('synbio.lock matches this export.');
    return rows;
  }

  function annotateExport(format, document, review) {
    if (!review || review.status === 'unlocked') return document;
    const notes = reviewNotes(review);
    if (!review.proceed) {
      return [`synbio.lock withheld this ${format} export.`, ...notes, ''].join('\n');
    }
    if (format === 'genbank') {
      const comment = notes.map((line) => `COMMENT     ${line}`).join('\n') + '\n';
      const at = String(document).indexOf('FEATURES');
      if (at < 0) return comment + document;
      return document.slice(0, at) + comment + document.slice(at);
    }
    const safe = notes.join(' ').replace(/--/g, '-');
    const comment = `<!-- synbio.lock ${safe} -->\n`;
    const text = String(document);
    const nl = text.indexOf('\n');
    if (nl < 0) return comment + text;
    return text.slice(0, nl + 1) + comment + text.slice(nl + 1);
  }

  function currentFromExport(opts) {
    const source = opts || {};
    const components = source.components || source.parts || [];
    const out = {};
    if (components.length) {
      out.design = {
        name: text(source.name || ''),
        parts: components.map((part) => ({
          id: part.displayId || part.id || part.name,
          role: part.role || part.type || '',
          sequence: part.sequence || '',
        })),
      };
      const sequences = components.filter((part) => part.sequence).map((part) => ({
        id: part.displayId || part.id || part.name,
        sequence: part.sequence,
      }));
      if (sequences.length) out.sequences = sequences;
    } else if (source.sequence) {
      const id = text(source.name || 'sequence');
      out.design = { name: id, parts: [{ id, role: 'sequence', sequence: source.sequence }] };
      out.sequences = [{ id, sequence: source.sequence }];
    }
    if (source.simulation) out.simulation = source.simulation;
    if (source.records) out.records = source.records;
    if (source.sequences && !out.sequences) out.sequences = source.sequences;
    if (source.hostCircuit != null) out.hostCircuit = source.hostCircuit;
    if (source.databaseClient != null) out.databaseClient = source.databaseClient;
    if (source.databaseCatalog != null) out.databaseCatalog = source.databaseCatalog;
    return out;
  }

  function versionToken(lockOrInput) {
    const lock = lockOrInput && lockOrInput.format === FORMAT ? lockOrInput : createLock(lockOrInput || {});
    return `${FORMAT}@${lock.signature}`;
  }

  function serialize(lock) {
    return canonicalize(lock);
  }

  return {
    VERSION,
    FORMAT,
    sha256,
    canonicalize,
    sequenceHash,
    createLock,
    check,
    diffLock,
    reviewExport,
    annotateExport,
    currentFromExport,
    parseEmbeddedLock,
    environmentFromSource,
    versionToken,
    serialize,
    liveVersions,
  };
});
