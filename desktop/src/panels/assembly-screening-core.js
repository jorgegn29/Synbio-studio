/* Assembly verification coverage.
   Enumerates predictable misassembly products from a design and asks
   whether colony PCR, a restriction digest, a Sanger read, or whole-plasmid
   sequencing would distinguish them. This is the check before the bench.
   Construct forensics compares traces afterwards and is not replaced here.
   The coverage count is a discrimination result, not a claim that a colony
   is correct. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AssemblyScreeningCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 1;
  const DEFAULT_REPEAT_BP = 12;
  const DEFAULT_GEL_BP = 40;
  const MAX_REPEAT_MODES = 8;
  const PRIMER_BP = 20;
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

  const ENZYMES = [
    { name: 'EcoRI', site: 'GAATTC', cut: 1 },
    { name: 'XbaI', site: 'TCTAGA', cut: 1 },
    { name: 'BamHI', site: 'GGATCC', cut: 1 },
    { name: 'HindIII', site: 'AAGCTT', cut: 1 },
    { name: 'PstI', site: 'CTGCAG', cut: 5 },
    { name: 'SpeI', site: 'ACTAGT', cut: 1 },
    { name: 'NotI', site: 'GCGGCCGC', cut: 2 },
    { name: 'XhoI', site: 'CTCGAG', cut: 1 },
    { name: 'NcoI', site: 'CCATGG', cut: 1 },
    { name: 'SmaI', site: 'CCCGGG', cut: 3 },
    { name: 'BsaI', site: 'GGTCTC', cut: 7 },
    { name: 'BbsI', site: 'GAAGAC', cut: 8 },
  ];

  function text(value) {
    return String(value ?? '').trim();
  }

  function key(value) {
    return text(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function dna(value) {
    return text(value).toUpperCase().replace(/[^ACGT]/g, '');
  }

  function number(value, fallback) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function rc(sequence) {
    const table = { A: 'T', C: 'G', G: 'C', T: 'A' };
    return sequence.split('').reverse().map((base) => table[base] || 'N').join('');
  }

  function loadModule(file, globalName) {
    if (typeof require === 'function') {
      try { return require('./' + file); } catch (_) { /* browser script */ }
    }
    if (typeof globalThis !== 'undefined' && globalThis[globalName]) return globalThis[globalName];
    return null;
  }

  function enzymeByName(name) {
    const id = key(name);
    return ENZYMES.find((enzyme) => key(enzyme.name) === id) || null;
  }

  function stockEnzymes(manifest) {
    const bench = loadModule('bench-capability-core.js', 'BenchCapabilityCore');
    const source = manifest || {};
    const normalized = bench ? bench.normalizeManifest(source) : {
      stock: Array.isArray(source.stock) ? source.stock : [],
    };
    const found = [];
    for (const item of normalized.stock || []) {
      if (!(Number(item.quantity) > 0)) continue;
      const known = enzymeByName(item.id);
      const kind = text(item.kind).toLowerCase();
      if (kind !== 'enzyme' && !known) continue;
      found.push(known ? known.name : text(item.id));
    }
    const unique = new Map();
    found.forEach((name) => { if (!unique.has(key(name))) unique.set(key(name), name); });
    return [...unique.values()].sort((a, b) => a.localeCompare(b));
  }

  function normalizeDesign(input) {
    const source = input || {};
    const parts = (Array.isArray(source.parts) ? source.parts : []).map((part, index) => ({
      id: text(part.id || `part${index + 1}`),
      role: text(part.role || (index === 0 ? 'backbone' : 'insert')).toLowerCase(),
      order: number(part.order, index),
      sequence: dna(part.sequence),
      left: dna(part.left ?? part.overhangLeft ?? part.homologyLeft ?? (Array.isArray(part.overhangs) ? part.overhangs[0] : '')),
      right: dna(part.right ?? part.overhangRight ?? part.homologyRight ?? (Array.isArray(part.overhangs) ? part.overhangs[1] : '')),
    })).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    const methodToken = text(source.method || 'golden_gate').toLowerCase().replace(/[\s-]+/g, '_');
    const repeatMinBp = number(source.repeatMinBp ?? source.repeat ?? source.minRepeatBp, DEFAULT_REPEAT_BP);
    return {
      method: methodToken || 'golden_gate',
      repeatMinBp: repeatMinBp > 0 ? Math.floor(repeatMinBp) : DEFAULT_REPEAT_BP,
      parts,
      steps: (Array.isArray(source.steps) ? source.steps : []).map((step) => ({
        id: text(step.id || step.part || 'step'),
        kind: text(step.kind || 'assemble'),
        part: text(step.part || ''),
        order: number(step.order, 0),
        line: Number.isInteger(step.line) ? step.line : null,
      })).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    };
  }

  function readBuildDesign(source) {
    const build = loadModule('synbio-build-engine.js', 'SynBioBuildEngine');
    if (!build || typeof build.extractAssemblyInputs !== 'function') {
      throw new Error('synbio-build-engine could not be loaded');
    }
    return normalizeDesign(build.extractAssemblyInputs(source));
  }

  function joinNoun(method) {
    return method === 'gibson' ? 'homologies' : 'overhangs';
  }

  function assemble(parts) {
    if (!parts.length) return null;
    for (let i = 0; i < parts.length; i++) {
      const next = parts[(i + 1) % parts.length];
      if (!parts[i].right || parts[i].right !== next.left) return null;
    }
    let sequence = '';
    const spans = [];
    const junctions = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const prev = parts[(i - 1 + parts.length) % parts.length];
      junctions.push({
        name: `${prev.id}/${part.id}`,
        upstream: prev.id,
        downstream: part.id,
        position: sequence.length,
      });
      const start = sequence.length;
      sequence += part.left + part.sequence;
      spans.push({
        id: part.id,
        role: part.role,
        start,
        end: sequence.length,
        left: part.left.length,
      });
    }
    return { sequence, length: sequence.length, spans, junctions };
  }

  function canonical(sequence) {
    let best = sequence;
    let doubled = sequence + sequence;
    for (let i = 1; i < sequence.length; i++) {
      const rotation = doubled.slice(i, i + sequence.length);
      if (rotation < best) best = rotation;
    }
    return best;
  }

  function sameCircle(a, b) {
    return a.length === b.length && canonical(a) === canonical(b);
  }

  function invertPart(part) {
    return {
      ...part,
      sequence: rc(part.sequence),
      left: rc(part.right),
      right: rc(part.left),
    };
  }

  function repeatModes(sequence, minBp) {
    const n = sequence.length;
    const min = Math.floor(minBp);
    if (!Number.isFinite(min) || min < 8 || n < min * 2) return [];
    const index = new Map();
    for (let i = 0; i + min <= n; i++) {
      const mer = sequence.slice(i, i + min);
      if (!index.has(mer)) index.set(mer, []);
      index.get(mer).push(i);
    }
    const found = [];
    const seen = new Set();
    for (const positions of index.values()) {
      for (let a = 0; a < positions.length; a++) {
        for (let b = a + 1; b < positions.length; b++) {
          let s1 = positions[a];
          let s2 = positions[b];
          if (s2 < s1 + min) continue;
          let length = min;
          while (s1 + length < s2 && s2 + length < n && sequence[s1 + length] === sequence[s2 + length]) length += 1;
          if (s1 > 0 && sequence[s1 - 1] === sequence[s2 - 1] && s2 - 1 >= s1 + length) continue;
          const product = sequence.slice(0, s1 + length) + sequence.slice(s2 + length);
          if (product.length < 40 || sameCircle(product, sequence)) continue;
          const token = canonical(product);
          if (seen.has(token)) continue;
          seen.add(token);
          found.push({ s1, s2, length, sequence: product });
        }
      }
    }
    found.sort((a, b) => b.length - a.length || a.s1 - b.s1 || a.s2 - b.s2);
    return found.slice(0, MAX_REPEAT_MODES);
  }

  function enumerate(design) {
    const spec = normalizeDesign(design);
    const noun = joinNoun(spec.method);
    const ordered = spec.parts;
    const correct = assemble(ordered);
    if (!correct) {
      throw new Error('The design parts do not form a closed assembly. Check overhangs or homologies.');
    }
    const modes = [];
    const seen = new Set([canonical(correct.sequence)]);
    function add(mode) {
      if (!mode.sequence || sameCircle(mode.sequence, correct.sequence)) return;
      const token = canonical(mode.sequence);
      if (seen.has(token)) return;
      seen.add(token);
      modes.push(mode);
    }

    const backbone = ordered.filter((part) => part.role === 'backbone');
    const inserts = ordered.filter((part) => part.role !== 'backbone');
    const closedBackbone = backbone.length ? assemble(backbone) : null;
    if (closedBackbone) {
      add({
        id: 'empty-backbone',
        kind: 'empty-backbone',
        part: backbone.map((part) => part.id).join('+'),
        sequence: closedBackbone.sequence,
        length: closedBackbone.length,
        cause: `recircularized empty backbone: backbone ${noun} are compatible and no insert ligated`,
        label: 'empty backbone',
      });
    }

    inserts.forEach((insert) => {
      const remaining = ordered.filter((part) => part.id !== insert.id);
      const omitted = assemble(remaining);
      if (!omitted) return;
      add({
        id: `omitted:${insert.id}`,
        kind: 'omitted',
        part: insert.id,
        sequence: omitted.sequence,
        length: omitted.length,
        cause: `omitted part ${insert.id}: flanking ${noun} still join`,
        label: `omitted part ${insert.id}`,
      });
    });

    inserts.forEach((insert) => {
      const flipped = ordered.map((part) => (part.id === insert.id ? invertPart(part) : part));
      const inverted = assemble(flipped);
      if (!inverted) return;
      add({
        id: `inverted:${insert.id}`,
        kind: 'inverted',
        part: insert.id,
        sequence: inverted.sequence,
        length: inverted.length,
        cause: `inverted insert ${insert.id}: ${noun} still join after reverse complement`,
        label: 'inverted insert',
      });
    });

    if (inserts.length) {
      const cassette = assemble([...backbone, ...inserts, ...inserts]);
      if (cassette) {
        add({
          id: 'dimer',
          kind: 'dimer',
          part: inserts.map((part) => part.id).join('+'),
          sequence: cassette.sequence,
          length: cassette.length,
          cause: `tandem insert dimer: the insert cassette ${noun} accept a second copy`,
          label: 'dimer',
        });
      }
      inserts.forEach((insert) => {
        const doubled = [];
        ordered.forEach((part) => {
          doubled.push(part);
          if (part.id === insert.id) doubled.push({ ...part });
        });
        const product = assemble(doubled);
        if (!product) return;
        add({
          id: `dimer:${insert.id}`,
          kind: 'dimer',
          part: insert.id,
          sequence: product.sequence,
          length: product.length,
          cause: `tandem insert dimer of ${insert.id}: part ${noun} accept a second copy`,
          label: 'dimer',
        });
      });
    }

    repeatModes(correct.sequence, spec.repeatMinBp).forEach((repeat) => {
      add({
        id: `repeat:${repeat.s1}-${repeat.s2}-${repeat.length}`,
        kind: 'repeat',
        part: '',
        sequence: repeat.sequence,
        length: repeat.sequence.length,
        cause: `repeat-mediated deletion between identical ${repeat.length} bp stretches`,
        label: 'repeat-mediated deletion',
        repeat: { start: repeat.s1, end: repeat.s2, length: repeat.length },
      });
    });

    modes.sort((a, b) => a.id.localeCompare(b.id));
    return {
      method: spec.method,
      repeatMinBp: spec.repeatMinBp,
      steps: spec.steps,
      correct: {
        sequence: correct.sequence,
        length: correct.length,
        junctions: correct.junctions,
        spans: correct.spans,
      },
      modes,
    };
  }

  function bindings(sequence, oligo) {
    if (!oligo || oligo.length < 8 || oligo.length > sequence.length) return [];
    const doubled = sequence + sequence;
    const sites = [];
    let from = 0;
    while (sites.length < 16) {
      const at = doubled.indexOf(oligo, from);
      if (at < 0 || at >= sequence.length) break;
      sites.push(at);
      from = at + 1;
    }
    return sites;
  }

  function amplicons(sequence, forward, reverse) {
    const fwd = bindings(sequence, forward);
    const revSites = bindings(sequence, rc(reverse));
    const sizes = [];
    const spans = [];
    const n = sequence.length;
    fwd.forEach((start) => {
      revSites.forEach((revAt) => {
        let size = revAt + reverse.length - start;
        if (size <= 0) size += n;
        if (size < forward.length + reverse.length || size >= n) return;
        sizes.push(size);
        spans.push({ start, size, end: (start + size) % n });
      });
    });
    sizes.sort((a, b) => a - b);
    spans.sort((a, b) => a.size - b.size);
    return { sizes, shortest: sizes.length ? sizes[0] : null, span: spans[0] || null };
  }

  function cutPositions(sequence, enzyme) {
    const n = sequence.length;
    const cuts = [];
    function scan(site, offset) {
      const doubled = sequence + sequence.slice(0, Math.max(0, site.length - 1));
      let from = 0;
      while (from < n) {
        const at = doubled.indexOf(site, from);
        if (at < 0 || at >= n) break;
        cuts.push(((at + offset) % n + n) % n);
        from = at + 1;
      }
    }
    scan(enzyme.site, enzyme.cut);
    const reversed = rc(enzyme.site);
    if (reversed !== enzyme.site) scan(reversed, enzyme.site.length - enzyme.cut);
    return [...new Set(cuts)].sort((a, b) => a - b);
  }

  function fragments(sequence, enzymes) {
    const cuts = [];
    enzymes.forEach((enzyme) => cuts.push(...cutPositions(sequence, enzyme)));
    const unique = [...new Set(cuts)].sort((a, b) => a - b);
    if (!unique.length) return [sequence.length];
    const lengths = unique.map((cut, index) => {
      const next = index + 1 < unique.length ? unique[index + 1] : unique[0] + sequence.length;
      return next - cut;
    });
    lengths.sort((a, b) => a - b);
    return lengths;
  }

  function patternsMatch(left, right, threshold) {
    if (left.length !== right.length) return false;
    return left.every((length, index) => Math.abs(length - right[index]) <= threshold);
  }

  function sliceCircular(sequence, start, length) {
    let out = '';
    const n = sequence.length;
    for (let i = 0; i < length; i++) out += sequence[(start + i + n) % n];
    return out;
  }

  function sangerWindow(sequence, primer, useful) {
    const sites = bindings(sequence, primer);
    if (!sites.length || !(useful > 0)) return null;
    const site = sites[0];
    const start = (site + primer.length) % sequence.length;
    return {
      site,
      start,
      end: (start + useful) % sequence.length,
      length: useful,
      sequence: sliceCircular(sequence, start, useful),
    };
  }

  function coversPosition(read, position, n) {
    if (!read) return false;
    const distance = (position - read.start + n) % n;
    return distance < read.length;
  }

  function aimedJunction(read, junctions, n) {
    let best = null;
    let bestDistance = Infinity;
    junctions.forEach((junction) => {
      const distance = (junction.position - read.site + n) % n;
      if (distance <= 0) return;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = junction;
      }
    });
    return best;
  }

  function normalizeKind(kind) {
    const token = key(kind);
    if (token === 'colonypcr' || token === 'cpcr' || token === 'pcr') return 'colony-pcr';
    if (token === 'digest' || token === 'restriction') return 'digest';
    if (token === 'sanger' || token === 'sequencing') return 'sanger';
    if (token === 'wholeplasmid' || token === 'plasmid' || token === 'whole') return 'whole-plasmid';
    return text(kind);
  }

  function normalizeAssay(assay, index) {
    const kind = normalizeKind(assay && assay.kind);
    const id = text((assay && (assay.id || assay.name)) || `${kind}-${index + 1}`);
    const base = {
      id,
      kind,
      line: Number.isInteger(assay && assay.line) ? assay.line : null,
    };
    if (kind === 'colony-pcr') {
      return { ...base, forward: dna(assay.forward), reverse: dna(assay.reverse) };
    }
    if (kind === 'digest') {
      const raw = Array.isArray(assay.enzymes) ? assay.enzymes : text(assay.enzymes).split(/[+,]/);
      return { ...base, enzymes: raw.map((item) => text(item)).filter(Boolean) };
    }
    if (kind === 'sanger') {
      return {
        ...base,
        primerName: text(assay.primerName || assay.name || id),
        primer: dna(assay.primer || assay.sequence),
        length: number(assay.length ?? assay.usefulLength, 0),
      };
    }
    return base;
  }

  function normalizePlan(plan) {
    const source = plan || {};
    const assays = (Array.isArray(source.assays) ? source.assays : []).map(normalizeAssay);
    return {
      gelResolutionBp: number(source.gelResolutionBp ?? source.gel, DEFAULT_GEL_BP),
      assays,
    };
  }

  function canonicalPlan(plan) {
    const normalized = normalizePlan(plan);
    const assays = normalized.assays.map((assay) => {
      const out = { id: assay.id, kind: assay.kind };
      if (assay.kind === 'colony-pcr') {
        out.forward = assay.forward;
        out.reverse = assay.reverse;
      } else if (assay.kind === 'digest') {
        out.enzymes = [...assay.enzymes].sort((a, b) => a.localeCompare(b));
      } else if (assay.kind === 'sanger') {
        out.primerName = assay.primerName;
        out.primer = assay.primer;
        out.length = assay.length;
      }
      return out;
    }).sort((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));
    return { gelResolutionBp: normalized.gelResolutionBp, assays };
  }

  function versionToken(plan) {
    return `assembly-screen@${VERSION}:${sha256(JSON.stringify(canonicalPlan(plan))).slice(0, 16)}`;
  }

  function resolveDigest(assay, stock) {
    const missingStock = [];
    const unknown = [];
    const enzymes = [];
    assay.enzymes.forEach((name) => {
      if (stock && !stock.some((item) => key(item) === key(name))) missingStock.push(name);
      const enzyme = enzymeByName(name);
      if (!enzyme) unknown.push(name);
      else enzymes.push(enzyme);
    });
    return { enzymes, missingStock, unknown };
  }

  function digestBands(sequence, resolved) {
    return fragments(sequence, resolved.enzymes);
  }

  function observeDifference(kind, correctValue, modeValue, threshold) {
    if (kind === 'digest') return !patternsMatch(correctValue, modeValue, threshold);
    if (correctValue == null && modeValue == null) return false;
    return correctValue !== modeValue;
  }

  function diagnostic(code, severity, message, line) {
    return { code, severity, message, line: Number.isInteger(line) ? line : null };
  }

  /**
   * Longest identical run shared by two junction strings.
   * Same k-mer index and extension repeatModes uses for a repeated stretch.
   * Returns null when the two strings share nothing as long as minBp.
   */
  function sharedStretch(left, right, minBp) {
    const a = dna(left);
    const b = dna(right);
    const min = Math.floor(Number(minBp));
    if (!a || !b || !(min >= 1) || a.length < min || b.length < min) return null;
    const index = new Map();
    for (let j = 0; j + min <= b.length; j++) {
      const mer = b.slice(j, j + min);
      if (!index.has(mer)) index.set(mer, []);
      index.get(mer).push(j);
    }
    let best = null;
    for (let i = 0; i + min <= a.length; i++) {
      const hits = index.get(a.slice(i, i + min));
      if (!hits) continue;
      for (const j of hits) {
        if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) continue;
        let length = min;
        while (i + length < a.length && j + length < b.length && a[i + length] === b[j + length]) length += 1;
        if (!best || length > best.length || (length === best.length && (i < best.aAt || (i === best.aAt && j < best.bAt)))) {
          best = { length, aAt: i, bAt: j };
        }
      }
    }
    return best;
  }

  function evaluate(design, plan, options = {}) {
    const enumerated = enumerate(design);
    const spec = normalizePlan(plan);
    const threshold = number(options.gelResolutionBp ?? spec.gelResolutionBp, DEFAULT_GEL_BP);
    const manifest = options.manifest || plan && plan.manifest || null;
    const stock = manifest ? stockEnzymes(manifest) : null;
    const diagnostics = [];
    const matrix = [];
    const covered = new Set();
    const assays = [...spec.assays].sort((a, b) => a.id.localeCompare(b.id) || a.kind.localeCompare(b.kind));

    assays.forEach((assay) => {
      if (assay.kind === 'colony-pcr') {
        const correctAmp = amplicons(enumerated.correct.sequence, assay.forward, assay.reverse);
        const rows = enumerated.modes.map((mode) => {
          const amp = amplicons(mode.sequence, assay.forward, assay.reverse);
          const same = correctAmp.shortest != null && correctAmp.shortest === amp.shortest;
          if (correctAmp.shortest != null && !same) covered.add(mode.id);
          return { mode: mode.id, kind: mode.kind, shortest: amp.shortest, same };
        });
        if (correctAmp.shortest == null) {
          diagnostics.push(diagnostic('W-SCR', 'warning', `W-SCR: colony PCR ${assay.id} primers do not bind the correct construct`, assay.line));
        }
        matrix.push({
          id: assay.id,
          kind: 'colony-pcr',
          line: assay.line,
          expectedBp: correctAmp.shortest,
          span: correctAmp.span,
          rows,
        });
        return;
      }

      if (assay.kind === 'digest') {
        const resolved = resolveDigest(assay, stock);
        resolved.missingStock.forEach((name) => {
          diagnostics.push(diagnostic('W-SCR', 'warning', `W-SCR: ${name} is not in the declared enzyme stock`, assay.line));
        });
        resolved.unknown.forEach((name) => {
          if (resolved.missingStock.includes(name)) return;
          diagnostics.push(diagnostic('W-SCR', 'warning', `W-SCR: ${name} has no recognition site in the screening table`, assay.line));
        });
        if (resolved.missingStock.length || !resolved.enzymes.length) {
          matrix.push({
            id: assay.id,
            kind: 'digest',
            enzymes: assay.enzymes,
            line: assay.line,
            skipped: true,
            expectedBands: [],
            rows: [],
            threshold,
          });
          return;
        }
        const correctBands = digestBands(enumerated.correct.sequence, resolved);
        const rows = enumerated.modes.map((mode) => {
          const bands = digestBands(mode.sequence, resolved);
          const same = patternsMatch(correctBands, bands, threshold);
          if (!same) covered.add(mode.id);
          if (same && mode.kind === 'inverted') {
            diagnostics.push(diagnostic(
              'W-SCR',
              'warning',
              `W-SCR: ${assay.enzymes.join('+')} does not distinguish the inverted insert (same pattern within ±${threshold} bp)`,
              assay.line,
            ));
          }
          return { mode: mode.id, kind: mode.kind, bands, same };
        });
        matrix.push({
          id: assay.id,
          kind: 'digest',
          enzymes: assay.enzymes,
          line: assay.line,
          expectedBands: correctBands,
          rows,
          threshold,
        });
        return;
      }

      if (assay.kind === 'sanger') {
        const correctRead = sangerWindow(enumerated.correct.sequence, assay.primer, assay.length);
        if (!correctRead) {
          diagnostics.push(diagnostic('W-SCR', 'warning', `W-SCR: Sanger primer ${assay.primerName} does not bind the correct construct`, assay.line));
          matrix.push({ id: assay.id, kind: 'sanger', primerName: assay.primerName, line: assay.line, rows: [] });
          return;
        }
        const junction = aimedJunction(correctRead, enumerated.correct.junctions, enumerated.correct.length);
        let gap = null;
        if (junction && !coversPosition(correctRead, junction.position, enumerated.correct.length)) {
          gap = (junction.position - correctRead.end + enumerated.correct.length) % enumerated.correct.length;
          diagnostics.push(diagnostic(
            'W-SCR',
            'warning',
            `W-SCR: Sanger read from ${assay.primerName} ends ${gap} bp before the ${junction.name} junction`,
            assay.line,
          ));
        }
        const rows = enumerated.modes.map((mode) => {
          const read = sangerWindow(mode.sequence, assay.primer, assay.length);
          const same = !!read && read.sequence === correctRead.sequence;
          if (!same) covered.add(mode.id);
          return { mode: mode.id, kind: mode.kind, same, bound: !!read };
        });
        matrix.push({
          id: assay.id,
          kind: 'sanger',
          primerName: assay.primerName,
          line: assay.line,
          junction: junction ? junction.name : null,
          gap,
          coveredJunction: !!(junction && gap == null),
          rows,
        });
        return;
      }

      if (assay.kind === 'whole-plasmid') {
        const rows = enumerated.modes.map((mode) => {
          const same = sameCircle(mode.sequence, enumerated.correct.sequence);
          if (!same) covered.add(mode.id);
          return { mode: mode.id, kind: mode.kind, same, length: mode.length };
        });
        matrix.push({
          id: assay.id,
          kind: 'whole-plasmid',
          line: assay.line,
          expectedBp: enumerated.correct.length,
          rows,
        });
      }
    });

    enumerated.modes.forEach((mode) => {
      if (covered.has(mode.id)) return;
      const pcr = matrix.find((row) => row.kind === 'colony-pcr' && row.rows.some((item) => item.mode === mode.id && item.same && item.shortest != null));
      let message;
      if (pcr && mode.kind === 'dimer') {
        const hit = pcr.rows.find((item) => item.mode === mode.id);
        message = `E-SCR: colony PCR ${pcr.id} yields ${hit.shortest} bp for both the correct construct and the dimer → mode not covered`;
      } else if (pcr) {
        const hit = pcr.rows.find((item) => item.mode === mode.id);
        message = `E-SCR: colony PCR ${pcr.id} yields ${hit.shortest} bp for both the correct construct and ${mode.label} → mode not covered`;
      } else {
        message = `E-SCR: ${mode.label} → mode not covered`;
      }
      diagnostics.push(diagnostic('E-SCR', 'error', message, pcr ? pcr.line : null));
    });

    const unique = [];
    const seenMsg = new Set();
    diagnostics.forEach((item) => {
      if (seenMsg.has(item.message)) return;
      seenMsg.add(item.message);
      unique.push(item);
    });
    unique.sort((a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message));

    const coverage = {
      covered: enumerated.modes.filter((mode) => covered.has(mode.id)).length,
      total: enumerated.modes.length,
    };
    coverage.label = `verification coverage ${coverage.covered}/${coverage.total} modes`;

    return {
      method: enumerated.method,
      correct: enumerated.correct,
      modes: enumerated.modes,
      steps: enumerated.steps,
      diagnostics: unique,
      matrix,
      coverage,
      threshold,
      stock,
    };
  }

  function parseVerify(source) {
    const lines = String(source || '').split(/\r?\n/);
    let mode = null;
    let gel = null;
    const assays = [];
    lines.forEach((line, index) => {
      const open = line.match(/^\s*verify\s*\{/i);
      if (open && !mode) {
        mode = 'verify';
        return;
      }
      if (mode && line.includes('}')) {
        mode = null;
        return;
      }
      if (mode !== 'verify') return;
      const gelMatch = line.match(/\bgel\s*[:=]\s*(\d+)/i);
      if (gelMatch) gel = Number(gelMatch[1]);
      const pcr = line.match(/\b(?:cpcr|colony-pcr|pcr)\s+(\S+)\s+([ACGT]+)\s+([ACGT]+)/i);
      if (pcr) {
        assays.push({ id: pcr[1], kind: 'colony-pcr', forward: pcr[2], reverse: pcr[3], line: index + 1 });
        return;
      }
      const digest = line.match(/\bdigest\s+([A-Za-z0-9+,\s]+)/i);
      if (digest) {
        assays.push({
          id: `digest-${assays.length + 1}`,
          kind: 'digest',
          enzymes: digest[1].split(/[+,]/).map((item) => item.trim()).filter(Boolean),
          line: index + 1,
        });
        return;
      }
      const sanger = line.match(/\bsanger\s+(\S+)\s+([ACGT]+)\s+(\d+)/i);
      if (sanger) {
        assays.push({
          id: sanger[1],
          kind: 'sanger',
          primerName: sanger[1],
          primer: sanger[2],
          length: Number(sanger[3]),
          line: index + 1,
        });
        return;
      }
      if (/\b(plasmid|whole-plasmid|whole)\b/i.test(line)) {
        assays.push({ id: 'whole-plasmid', kind: 'whole-plasmid', line: index + 1 });
      }
    });
    return { gelResolutionBp: gel == null ? DEFAULT_GEL_BP : gel, assays };
  }

  function manifestFromSource(source, explicit) {
    if (explicit) return explicit;
    if (!/^\s*bench\s*\{/m.test(String(source || ''))) return null;
    const bench = loadModule('bench-capability-core.js', 'BenchCapabilityCore');
    if (!bench) return null;
    return bench.parseDeclaredBench(source).manifest;
  }

  function evaluateSource(source, options = {}) {
    const design = readBuildDesign(source);
    if (!design.parts.length) return null;
    const plan = parseVerify(source);
    return evaluate(design, plan, {
      manifest: manifestFromSource(source, options.manifest),
      gelResolutionBp: options.gelResolutionBp,
    });
  }

  function uniqueOligo(sequence, preferred, length) {
    const n = sequence.length;
    for (let delta = 0; delta < n; delta++) {
      for (const at of [preferred + delta, preferred - delta]) {
        const start = ((at % n) + n) % n;
        const oligo = sliceCircular(sequence, start, length);
        if (bindings(sequence, oligo).length === 1) return { start, oligo };
      }
    }
    return null;
  }

  function cassetteOf(enumerated) {
    const spans = enumerated.correct.spans.filter((span) => span.role !== 'backbone');
    if (!spans.length) return null;
    return { start: spans[0].start, end: spans[spans.length - 1].end };
  }

  function minimalPlan(design, options = {}) {
    const enumerated = enumerate(design);
    const threshold = number(options.gelResolutionBp ?? options.gel, DEFAULT_GEL_BP);
    const stock = options.manifest ? stockEnzymes(options.manifest) : [];
    const sequence = enumerated.correct.sequence;
    const n = sequence.length;
    const candidates = [];

    const cassette = cassetteOf(enumerated);
    if (cassette && n > PRIMER_BP * 4) {
      const forward = uniqueOligo(sequence, cassette.start - 40 - PRIMER_BP, PRIMER_BP);
      const reverseAt = uniqueOligo(sequence, cassette.end + 20, PRIMER_BP);
      if (forward && reverseAt) {
        candidates.push({
          id: 'cPCR-flank',
          kind: 'colony-pcr',
          forward: forward.oligo,
          reverse: rc(reverseAt.oligo),
        });
      }
    }

    enumerated.modes.filter((mode) => mode.kind === 'inverted').forEach((mode) => {
      const span = enumerated.correct.spans.find((item) => item.id === mode.part);
      if (!span) return;
      const bodyStart = span.start + (span.left || 0);
      const forward = uniqueOligo(sequence, bodyStart + 30, PRIMER_BP);
      const reverseAt = uniqueOligo(sequence, 8, PRIMER_BP);
      if (!forward || !reverseAt || forward.oligo === reverseAt.oligo) return;
      candidates.push({
        id: `cPCR-orient-${mode.part}`,
        kind: 'colony-pcr',
        forward: forward.oligo,
        reverse: rc(reverseAt.oligo),
      });
    });

    enumerated.correct.junctions.forEach((junction) => {
      const primerStart = junction.position - 60;
      const primer = uniqueOligo(sequence, primerStart, PRIMER_BP);
      if (!primer) return;
      const useful = ((junction.position - (primer.start + PRIMER_BP) + n) % n) + 30;
      if (useful < 40 || useful > 800) return;
      candidates.push({
        id: `sanger-${junction.name.replace('/', '-')}`,
        kind: 'sanger',
        primerName: `Seq-${junction.name.replace('/', '-')}`,
        primer: primer.oligo,
        length: useful,
      });
    });

    const digestNames = stock.filter((name) => enzymeByName(name));
    for (let i = 0; i < digestNames.length; i++) {
      candidates.push({ id: `digest-${digestNames[i]}`, kind: 'digest', enzymes: [digestNames[i]] });
      for (let j = i + 1; j < digestNames.length; j++) {
        const pair = [digestNames[i], digestNames[j]];
        candidates.push({ id: `digest-${pair.join('+')}`, kind: 'digest', enzymes: pair });
      }
    }

    function gain(assay, uncovered) {
      const resolved = assay.kind === 'digest' ? resolveDigest(assay, stock) : null;
      if (assay.kind === 'digest' && (resolved.missingStock.length || !resolved.enzymes.length)) return [];
      if (assay.kind === 'colony-pcr') {
        const correctAmp = amplicons(sequence, assay.forward, assay.reverse);
        if (correctAmp.shortest == null) return [];
        return enumerated.modes.filter((mode) => {
          if (!uncovered.has(mode.id)) return false;
          const amp = amplicons(mode.sequence, assay.forward, assay.reverse);
          return correctAmp.shortest !== amp.shortest;
        }).map((mode) => mode.id);
      }
      if (assay.kind === 'digest') {
        const correctBands = digestBands(sequence, resolved);
        return enumerated.modes.filter((mode) => {
          if (!uncovered.has(mode.id)) return false;
          return !patternsMatch(correctBands, digestBands(mode.sequence, resolved), threshold);
        }).map((mode) => mode.id);
      }
      if (assay.kind === 'sanger') {
        const correctRead = sangerWindow(sequence, assay.primer, assay.length);
        if (!correctRead) return [];
        return enumerated.modes.filter((mode) => {
          if (!uncovered.has(mode.id)) return false;
          const read = sangerWindow(mode.sequence, assay.primer, assay.length);
          return !read || read.sequence !== correctRead.sequence;
        }).map((mode) => mode.id);
      }
      return [];
    }

    const uncovered = new Set(enumerated.modes.map((mode) => mode.id));
    const selected = [];
    const cost = { 'colony-pcr': 1, digest: 2, sanger: 3 };
    while (uncovered.size) {
      let best = null;
      let bestGain = [];
      candidates.forEach((assay) => {
        if (selected.some((item) => item.id === assay.id)) return;
        const coveredIds = gain(assay, uncovered);
        if (!coveredIds.length) return;
        const better = !best
          || coveredIds.length > bestGain.length
          || (coveredIds.length === bestGain.length && cost[assay.kind] < cost[best.kind])
          || (coveredIds.length === bestGain.length && cost[assay.kind] === cost[best.kind] && assay.id < best.id);
        if (better) {
          best = assay;
          bestGain = coveredIds;
        }
      });
      if (!best) break;
      selected.push({ ...best, covers: [...bestGain].sort() });
      bestGain.forEach((id) => uncovered.delete(id));
    }

    if (uncovered.size) {
      selected.push({
        id: 'whole-plasmid',
        kind: 'whole-plasmid',
        covers: [...uncovered].sort(),
      });
      uncovered.clear();
    }

    const assays = selected.map((assay) => {
      const out = { id: assay.id, kind: assay.kind, covers: assay.covers };
      if (assay.kind === 'colony-pcr') {
        const amp = amplicons(sequence, assay.forward, assay.reverse);
        out.forward = assay.forward;
        out.reverse = assay.reverse;
        out.expectedBp = amp.shortest;
      } else if (assay.kind === 'digest') {
        const resolved = resolveDigest(assay, stock);
        out.enzymes = [...assay.enzymes];
        out.expectedBands = digestBands(sequence, resolved);
      } else if (assay.kind === 'sanger') {
        out.primerName = assay.primerName;
        out.primer = assay.primer;
        out.length = assay.length;
        const read = sangerWindow(sequence, assay.primer, assay.length);
        const junction = read ? aimedJunction(read, enumerated.correct.junctions, n) : null;
        out.expectedJunction = junction ? junction.name : null;
      } else if (assay.kind === 'whole-plasmid') {
        out.expectedBp = n;
      }
      return out;
    });

    const coveredCount = enumerated.modes.length - uncovered.size;
    return {
      gelResolutionBp: threshold,
      assays,
      coverage: {
        covered: coveredCount,
        total: enumerated.modes.length,
        label: `verification coverage ${coveredCount}/${enumerated.modes.length} modes`,
      },
    };
  }

  function mapAnnotations(result) {
    const sequenceLength = result && result.correct ? result.correct.length : 0;
    const features = [];
    const bands = [];
    (result && result.matrix ? result.matrix : []).forEach((row) => {
      if (row.kind === 'colony-pcr' && row.span && row.expectedBp) {
        const start = row.span.start + 1;
        let end = row.span.start + row.span.size;
        if (end > sequenceLength) end = sequenceLength;
        features.push({
          type: 'primer_bind',
          label: `${row.id} ${row.expectedBp} bp`,
          start,
          end,
          strand: 1,
          color: '#3fb950',
          size: row.expectedBp,
        });
      }
      if (row.kind === 'digest' && row.expectedBands && row.expectedBands.length) {
        bands.push({ id: row.id, enzymes: row.enzymes || [], lengths: row.expectedBands });
      }
      if (row.kind === 'whole-plasmid' && row.expectedBp) {
        features.push({
          type: 'misc_feature',
          label: `expected ${row.expectedBp} bp`,
          start: 1,
          end: sequenceLength || row.expectedBp,
          strand: 1,
          color: '#58a6ff',
          size: row.expectedBp,
        });
      }
    });
    return {
      features,
      bands,
      label: result && result.coverage ? result.coverage.label : '',
    };
  }

  return {
    VERSION,
    DEFAULT_GEL_BP,
    DEFAULT_REPEAT_BP,
    ENZYMES,
    enumerate,
    evaluate,
    evaluateSource,
    minimalPlan,
    versionToken,
    stockEnzymes,
    mapAnnotations,
    parseVerify,
    normalizeDesign,
    readBuildDesign,
    canonicalPlan,
    sharedStretch,
  };
});
