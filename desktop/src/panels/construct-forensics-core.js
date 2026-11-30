(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ConstructForensicsCore = api;
})(typeof self === 'object' ? self : globalThis, function () {
  'use strict';

  const VERSION = '1.0';
  const MAX_LENGTH = 50000;
  const MAX_REFERENCES = 8;
  const MAX_SAMPLES = 24;
  const DNA = /^[ACGTRYSWKMBDHVN]+$/;
  const CLEAN = /^[ACGT]+$/;
  const COMPLEMENT = { A: 'T', C: 'G', G: 'C', T: 'A', R: 'Y', Y: 'R', S: 'S', W: 'W', K: 'M', M: 'K', B: 'V', V: 'B', D: 'H', H: 'D', N: 'N' };
  const reverse = (seq) => Array.from(seq).reverse().map((base) => COMPLEMENT[base]).join('');
  const mod = (value, size) => ((value % size) + size) % size;
  const rotate = (seq, by) => seq.slice(by) + seq.slice(0, by);
  const plain = (value, limit = 140) => String(value ?? '').trim().slice(0, limit);

  function normalize(record) {
    const sequence = String(record.sequence ?? '').replace(/\s/g, '').toUpperCase();
    if (sequence.length < 80 || sequence.length > MAX_LENGTH || !DNA.test(sequence)) {
      throw new Error('Cada secuencia debe contener de 80 a 50.000 bases de ADN IUPAC.');
    }
    const features = (Array.isArray(record.features) ? record.features : []).slice(0, 300).map((feature) => {
      const segments = (Array.isArray(feature.segments) ? feature.segments : []).slice(0, 100);
      if (!segments.length || segments.some((s) => !Array.isArray(s) || s.length !== 2 || !Number.isInteger(s[0]) || !Number.isInteger(s[1]) || s[0] < 0 || s[1] <= s[0] || s[1] > sequence.length)) {
        throw new Error('Hay una anotación fuera de las coordenadas de la secuencia.');
      }
      return { name: plain(feature.name) || 'Región', type: plain(feature.type, 40), strand: feature.strand === -1 ? -1 : 1, partial: feature.partial === true, segments };
    });
    return { name: plain(record.name) || 'Sin nombre', source: plain(record.source, 180), sequence,
      topology: record.topology === 'linear' ? 'linear' : 'circular', features,
      skipped: Number.isSafeInteger(record.skipped) && record.skipped >= 0 ? record.skipped : 0 };
  }

  function genbank(text, source) {
    const locus = text.match(/^LOCUS[ \t]+(\S+)[ \t]+(\d+)[ \t]+bp\b([^\r\n]*)/im);
    const origin = text.match(/^ORIGIN[^\r\n]*\r?\n([\s\S]*?)^\/\//im);
    if (!locus || !origin) throw new Error('GenBank requiere LOCUS en bp, ORIGIN y cierre //.');
    const sequence = origin[1].replace(/[\d\s]/g, '');
    if (sequence.length !== Number(locus[2])) throw new Error(`LOCUS y ORIGIN no coinciden en ${locus[1]}.`);
    const table = text.match(/^FEATURES[^\r\n]*\r?\n([\s\S]*?)(?=^\S)/im)?.[1] || '';
    let skipped = 0;
    const features = [];
    for (const entry of table.split(/\r?\n(?= {5}\S)/)) {
      const header = entry.match(/^ {5}(\S+)\s+([^\r\n]+)/);
      if (!header || header[1] === 'source') continue;
      const continuation = entry.slice(header[0].length).split(/\r?\n/).slice(1);
      const locationLines = continuation.findIndex((line) => /^\s*\//.test(line));
      const location = (header[2] + continuation.slice(0, locationLines < 0 ? continuation.length : locationLines).join('')).replace(/\s/g, '');
      const span = '[<>]?\\d+(?:\\.\\.[<>]?\\d+)?';
      const simple = new RegExp(`^(?:${span}|join\\(${span}(?:,${span})+\\))$`);
      const complement = location.startsWith('complement(') && location.endsWith(')');
      const body = complement ? location.slice(11, -1) : location;
      if (!simple.test(body) || features.length >= 300) { skipped++; continue; }
      const segments = [...body.matchAll(/(\d+)(?:\.\.[<>]?(\d+))?/g)].map((match) => [Number(match[1]) - 1, Number(match[2] || match[1])]);
      if (segments.some(([start, end]) => start < 0 || end <= start || end > sequence.length)) { skipped++; continue; }
      const label = entry.match(/\/(?:label|gene|product)=(?:"([^"]+)"|([^\r\n]+))/);
      features.push({ name: (label?.[1] || label?.[2] || header[1]).replace(/\s+/g, ' '), type: header[1], strand: complement ? -1 : 1, partial: /[<>]/.test(location), segments });
    }
    return normalize({ name: locus[1], sequence, source, topology: /\bcircular\b/i.test(locus[3]) ? 'circular' : 'linear', features, skipped });
  }

  function parse(text, source = 'Texto pegado') {
    const input = String(text).trim();
    if (!input) throw new Error('El archivo no contiene secuencias.');
    if (/^LOCUS\s/m.test(input)) {
      const records = input.split(/(?=^LOCUS\s)/m).filter((item) => item.trim());
      if (records.length > MAX_SAMPLES) throw new Error('El archivo supera los 24 registros.');
      return records.map((record) => genbank(record, source));
    }
    if (input.startsWith('>')) {
      const records = input.split(/(?=^>)/m);
      if (records.length > MAX_SAMPLES) throw new Error('El archivo supera los 24 registros.');
      return records.map((record) => {
        const [header, ...lines] = record.split(/\r?\n/);
        return normalize({ name: header.slice(1), source, sequence: lines.join('') });
      });
    }
    return [normalize({ name: source, source, sequence: input })];
  }

  function project(input) {
    if (input?.format !== 'synbio-construct-forensics' || input.version !== 1) throw new Error('Formato de expediente no reconocido.');
    if (!Array.isArray(input.references) || !Array.isArray(input.samples) || input.references.length > MAX_REFERENCES || input.samples.length > MAX_SAMPLES) {
      throw new Error('Un expediente admite hasta 8 referencias y 24 muestras.');
    }
    const references = input.references.map(normalize);
    const samples = input.samples.map((sample) => ({ ...normalize(sample),
      expected: Number.isInteger(sample.expected) && sample.expected >= 0 && sample.expected < references.length ? sample.expected : null,
      partial: sample.partial === true }));
    return { format: input.format, version: 1, name: plain(input.name) || 'Expediente local', demo: input.demo === true, references, samples };
  }

  // One unique exact seed identifies a diagonal. Repeated seeds are deliberately ignored.
  function makeIndex(ref, circular, k) {
    const text = circular ? ref + ref : ref;
    const seeds = new Map();
    const count = circular ? ref.length : ref.length - k + 1;
    for (let i = 0; i < count; i++) {
      const seed = text.slice(i, i + k);
      if (!CLEAN.test(seed)) continue;
      seeds.set(seed, seeds.has(seed) ? -1 : i);
    }
    return { ref, text, circular, seeds, k };
  }

  function blocks(index, query) {
    const { ref, text, circular, seeds, k } = index;
    const visited = new Map();
    const found = [];
    for (let q = 0; q <= query.length - k; q += 3) {
      const r = seeds.get(query.slice(q, q + k));
      if (r === undefined || r === -1) continue;
      const diagonal = circular ? mod(r - q, ref.length) : r - q;
      if ((visited.get(diagonal) || 0) >= q + k) continue;
      let left = 0;
      let right = k;
      const getBase = (pos) => circular ? ref[mod(pos, ref.length)] : text[pos];
      while (left < q && left + right < ref.length && getBase(r - left - 1) === query[q - left - 1] && CLEAN.test(query[q - left - 1])) left++;
      while (q + right < query.length && left + right < ref.length && getBase(r + right) === query[q + right] && CLEAN.test(query[q + right])) right++;
      visited.set(diagonal, q + right);
      if (right + left >= k + 2) found.push({ r: circular ? mod(r - left, ref.length) : r - left, q: q - left, len: right + left, strand: 1 });
    }
    return found;
  }

  function alignOrigin(reference, sample, indexed, reversed) {
    const ref = reference.sequence;
    const circular = reference.topology === 'circular';
    const forward = sample.sequence;
    if (CLEAN.test(ref) && forward.length === ref.length) {
      for (const [query, strand] of [[forward, 1], [reversed, -1]]) {
        const at = circular ? (query + query).indexOf(ref) : query === ref ? 0 : -1;
        if (at >= 0 && at < query.length) return { query: rotate(query, at), ref, rCut: 0, qCut: at, strand, exact: true };
      }
    }
    const orientations = [[forward, 1], [reversed, -1]].map(([query, strand]) => {
      const hits = blocks(indexed, query);
      // Disjoint query coverage, so overlapping anchors cannot inflate orientation support.
      const spans = hits.slice().sort((a, b) => a.q - b.q);
      let end = 0;
      let total = 0;
      for (const hit of spans) {
        total += Math.max(0, hit.q + hit.len - Math.max(end, hit.q));
        end = Math.max(end, hit.q + hit.len);
      }
      return { query, strand, total, anchor: hits.reduce((best, hit) => hit.len > (best?.len || 0) ? hit : best, null) };
    }).sort((a, b) => b.total - a.total || (b.anchor?.len || 0) - (a.anchor?.len || 0));
    const { query, strand, anchor } = orientations[0];
    if (!circular || !anchor) return { query, ref, strand, rCut: 0, qCut: 0, exact: false };
    if (sample.partial) {
      const rCut = mod(anchor.r - anchor.q - Math.max(0, Math.floor((ref.length - query.length) / 2)), ref.length);
      return { query, ref: rotate(ref, rCut), rCut, qCut: 0, strand, exact: false };
    }
    // Put the analysis cut inside the longest anchor so an indel at the file origin is internal.
    const middle = Math.floor(anchor.len / 2);
    const rCut = mod(anchor.r + middle, ref.length);
    const qCut = anchor.q + middle;
    return { query: rotate(query, qCut), ref: rotate(ref, rCut), rCut, qCut, strand, exact: false };
  }

  function chain(hits) {
    const limited = hits.length > 420;
    const ordered = hits.slice().sort((a, b) => b.len - a.len).slice(0, 420).sort((a, b) => a.r - b.r || a.q - b.q);
    const scores = new Float64Array(ordered.length);
    const prev = new Int32Array(ordered.length).fill(-1);
    let best = -1;
    ordered.forEach((hit, i) => {
      scores[i] = hit.len;
      for (let j = 0; j < i; j++) {
        const before = ordered[j];
        const trim = Math.max(0, before.r + before.len - hit.r, before.q + before.len - hit.q);
        if (trim < hit.len && scores[j] + hit.len - trim > scores[i]) {
          scores[i] = scores[j] + hit.len - trim;
          prev[i] = j;
        }
      }
      if (best < 0 || scores[i] > scores[best]) best = i;
    });
    const primary = [];
    for (let i = best; i >= 0; i = prev[i]) primary.push(ordered[i]);
    primary.reverse();
    for (let i = 1; i < primary.length; i++) {
      const before = primary[i - 1];
      const hit = primary[i];
      const trim = Math.max(0, before.r + before.len - hit.r, before.q + before.len - hit.q);
      primary[i] = { ...hit, r: hit.r + trim, q: hit.q + trim, len: hit.len - trim };
    }
    return { primary, limited };
  }

  const overlaps = (start, end, at, size) => Math.max(0, Math.min(end, at + size) - Math.max(start, at));
  const occupied = (items, key, start, length) => items.reduce((n, item) => n + overlaps(start, start + length, item[key], item.len), 0);

  function structural(index, query, primary, forward) {
    const backwards = blocks(index, reverse(query)).map((hit) => ({ ...hit, q: query.length - hit.q - hit.len, strand: -1 }));
    const unclaimed = [...forward, ...backwards].flatMap((hit) => {
      const result = [];
      const end = hit.q + hit.len;
      let from = hit.q;
      function add(to) {
        const len = to - from;
        if (len < 40) return;
        const offset = hit.strand === 1 ? from - hit.q : end - to;
        result.push({ ...hit, r: hit.r + offset, q: from, len });
      }
      for (const block of primary) {
        if (block.q >= end) break;
        if (block.q + block.len <= from) continue;
        add(block.q);
        from = Math.max(from, block.q + block.len);
      }
      add(end);
      return result;
    });
    const selected = [];
    for (const hit of unclaimed.sort((a, b) => b.len - a.len)) {
      if (occupied(selected, 'q', hit.q, hit.len)) continue;
      const overlap = occupied(primary, 'r', hit.r, hit.len) / hit.len;
      const type = overlap >= 0.9 ? 'duplicate' : overlap > 0.1 ? 'unresolved' : hit.strand < 0 ? 'inversion' : 'reorder';
      selected.push({ ...hit, type });
      if (selected.length === 120) break;
    }
    return selected;
  }

  function alignGap(ref, query) {
    const width = query.length + 1;
    const directions = new Uint8Array((ref.length + 1) * width);
    let previous = new Uint16Array(width).map((_, i) => i);
    let current = new Uint16Array(width);
    for (let i = 1; i <= ref.length; i++) {
      current[0] = i;
      for (let j = 1; j < width; j++) {
        const diag = previous[j - 1] + Number(ref[i - 1] !== query[j - 1]);
        const del = previous[j] + 1;
        const ins = current[j - 1] + 1;
        const min = Math.min(diag, del, ins);
        directions[i * width + j] = diag === min ? 0 : del === min ? 1 : 2;
        current[j] = min;
      }
      [previous, current] = [current, previous];
    }
    let i = ref.length;
    let j = query.length;
    const ops = [];
    while (i || j) {
      const direction = !i ? 2 : !j ? 1 : directions[i * width + j];
      if (direction === 1) { ops.push('deletion'); i--; }
      else if (direction === 2) { ops.push('insertion'); j--; }
      else {
        i--;
        j--;
        ops.push(!CLEAN.test(ref[i] + query[j]) ? 'ambiguous' : ref[i] === query[j] ? 'match' : 'substitution');
      }
    }
    return ops.reverse();
  }

  function compare(reference, sample, cached, reversed = reverse(sample.sequence)) {
    const k = reference.sequence.length < 350 ? 9 : 15;
    const origin = alignOrigin(reference, sample, cached || makeIndex(reference.sequence, reference.topology === 'circular', k), reversed);
    const { ref, query, rCut, qCut, strand, exact } = origin;
    const confirmed = [];
    const events = [];
    let anchorCount = 0;
    let alignedBases = 0;
    let comparable = 0;
    let matches = 0;
    let budget = 1000000;

    function gap(r, q, re, qe, split, terminal) {
      const rn = re - r;
      const qn = qe - q;
      if (!rn && !qn) return;
      const cost = (rn + 1) * (qn + 1);
      const ambiguousIndel = (!rn && !CLEAN.test(query.slice(q, qe))) || (!qn && !CLEAN.test(ref.slice(r, re)));
      if (split || (sample.partial && terminal) || cost > Math.min(200000, budget) || (!anchorCount && !exact) || ambiguousIndel) {
        events.push({ type: 'unresolved', r, q, rn, qn, reason: split ? 'Hay bloques fuera de orden en este intervalo.' : sample.partial && terminal ? 'Extremo sin cobertura demostrada.' : 'Sin anclaje suficiente para atribuir bases con fiabilidad.' });
        return;
      }
      budget -= cost;
      const ops = alignGap(ref.slice(r, re), query.slice(q, qe));
      const edits = ops.filter((type) => type !== 'match').length;
      if (Math.min(rn, qn) >= 40 && edits > ops.length * 0.32 && !ops.includes('ambiguous') && CLEAN.test(ref.slice(r, re) + query.slice(q, qe))) {
        events.push({ type: 'divergent', r, q, rn, qn, reason: 'Intervalo flanqueado por anclas, sin correspondencia base a base fiable.' });
        return;
      }
      let i = 0;
      while (i < ops.length) {
        const type = ops[i];
        let count = 1;
        while (ops[i + count] === type) count++;
        const nr = type === 'insertion' ? 0 : count;
        const nq = type === 'deletion' ? 0 : count;
        const known = CLEAN.test(ref.slice(r, r + nr) + query.slice(q, q + nq));
        if (type === 'match') { matches += count; confirmed.push({ r, q, len: count, strand: 1 }); }
        else events.push({ type: known ? type : 'ambiguous', r, q, rn: nr, qn: nq });
        if (known) comparable += count;
        if (nr && nq && known) alignedBases += nr;
        r += nr;
        q += nq;
        i += count;
      }
    }

    if (exact) {
      matches = comparable = alignedBases = ref.length;
      confirmed.push({ r: 0, q: 0, len: ref.length, strand: 1 });
    } else {
      const index = makeIndex(ref, false, k);
      const forward = blocks(index, query);
      const { primary, limited } = chain(forward);
      const extra = structural(index, query, primary, forward);
      anchorCount = primary.length;
      let r = 0;
      let q = 0;
      for (const hit of [...primary, { r: ref.length, q: query.length, len: 0 }]) {
        const split = extra.some((item) => overlaps(r, hit.r, item.r, item.len) || overlaps(q, hit.q, item.q, item.len));
        gap(r, q, hit.r, hit.q, split || limited, r === 0 || hit.len === 0);
        if (hit.len) {
          confirmed.push(hit);
          matches += hit.len;
          comparable += hit.len;
          alignedBases += hit.len;
        }
        r = hit.r + hit.len;
        q = hit.q + hit.len;
      }
      for (const hit of extra) events.push({ ...hit, rn: hit.len, qn: hit.len });
    }

    return { exact, strand, rCut, qCut, referenceLength: ref.length, sampleLength: query.length,
      identity: comparable ? matches / comparable : null, coverage: alignedBases / ref.length, matches,
      events: events.sort((a, b) => a.r - b.r || a.q - b.q), confirmed };
  }

  function spans(at, length, cut, size, strand = 1) {
    if (!length) return [];
    const start = mod(at + cut, size);
    const first = Math.min(length, size - start);
    const parts = [[start, start + first]];
    if (first < length) parts.push([0, length - first]);
    return strand === -1 ? parts.map(([a, b]) => [size - b, size - a]) : parts;
  }

  function featureImpact(reference, detail) {
    const { rCut, confirmed, events } = detail;
    const size = reference.sequence.length;
    const coverage = confirmed.flatMap((block) => spans(block.r, block.len, rCut, size));
    const effects = events.map((event) => ({ event, parts: spans(event.r, event.rn, rCut, size),
      site: reference.topology === 'linear' ? event.r : mod(event.r + rCut, size) }));
    return reference.features.map((feature) => {
      const total = feature.segments.reduce((n, [a, b]) => n + b - a, 0);
      const covered = feature.segments.reduce((n, [a, b]) => n + coverage.reduce((sum, [c, d]) => sum + overlaps(a, b, c, d - c), 0), 0);
      const linked = effects.map(({ event, parts, site }, i) => feature.segments.some(([a, b]) =>
        event.rn ? parts.some(([c, d]) => overlaps(a, b, c, d - c)) : a <= site && site <= b || (site === 0 && reference.topology === 'circular' && b === size)) ? i : -1).filter((i) => i >= 0);
      const known = linked.some((i) => !['ambiguous', 'unresolved'].includes(events[i].type));
      return { ...feature, coverage: Math.min(1, covered / total), linked,
        status: known ? 'changed' : linked.length || covered !== total || feature.partial ? 'uncertain' : 'identical' };
    });
  }

  function variantKeys(reference, sequence, detail) {
    const oriented = detail.strand === 1 ? sequence : reverse(sequence);
    const refText = reference.sequence + reference.sequence;
    const sampleText = oriented + oriented;
    const results = [];
    for (const [index, event] of detail.events.entries()) {
      if (!['substitution', 'insertion', 'deletion'].includes(event.type) || Math.max(event.rn, event.qn) > 100) continue;
      const position = reference.topology === 'circular' ? mod(event.r + detail.rCut, detail.referenceLength) : event.r;
      const q = mod(event.q + detail.qCut, detail.sampleLength);
      const before = refText.slice(position, position + event.rn);
      const after = sampleText.slice(q, q + event.qn);
      // Indel placements inside repeats can differ. Compare the reported allele at the same boundary only.
      results.push({ position, type: event.type, before, after, index });
    }
    return results;
  }

  function run(input, onRow = () => {}) {
    const data = project(input);
    if (!data.references.length || !data.samples.length) throw new Error('Importa al menos una referencia y una muestra.');
    const indexes = data.references.map((ref) => makeIndex(ref.sequence, ref.topology === 'circular', ref.sequence.length < 350 ? 9 : 15));
    const rows = data.samples.map((sample, index) => {
      const reversed = reverse(sample.sequence);
      let variants = [];
      const cells = data.references.map((ref, i) => {
        const result = compare(ref, sample, indexes[i], reversed);
        if (i === sample.expected) variants = variantKeys(ref, sample.sequence, result);
        return { exact: result.exact, identity: result.identity, coverage: result.coverage, matches: result.matches, events: result.events.length };
      });
      const exact = cells.flatMap((cell, i) => cell.exact ? [i] : []);
      const rank = cells.map((cell, i) => ({ i, ...cell })).sort((a, b) => Number(b.exact) - Number(a.exact) || b.matches - a.matches || b.coverage - a.coverage);
      const expected = sample.expected;
      let verdict = 'unassigned';
      if (sample.partial) verdict = 'partial';
      else if (exact.length > 1) verdict = 'indistinguishable';
      else if (expected !== null && exact[0] === expected) verdict = 'match';
      else if (expected !== null && exact.length === 1) verdict = 'alternate';
      else if (expected !== null) verdict = cells[expected].coverage >= 0.8 ? 'review' : 'low';
      onRow(index + 1, data.samples.length);
      return { cells, exact, rank: rank.map((cell) => cell.i), verdict, variants };
    });
    return rows;
  }

  function demo() {
    let state = 1536;
    const random = (length) => Array.from({ length }, () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return 'ACGT'[state >>> 30];
    }).join('');
    const original = random(3670);
    const alternate = original.slice(0, 1120) + random(430) + original.slice(1550);
    const mutate = (base) => 'ACGT'[('ACGT'.indexOf(base) + 1) % 4];
    const edited = original.slice(0, 1213) + mutate(original[1213]) + original.slice(1214, 1800) + 'ACGTCGA' + original.slice(1800, 2670) + original.slice(2682);
    const inversion = original.slice(0, 1120) + reverse(original.slice(1120, 1550)) + original.slice(1550);
    const duplicate = original.slice(0, 2450) + original.slice(2180, 2450) + original.slice(2450);
    const samples = [
      ['A01 · Origen desplazado', rotate(original, 1360)], ['A02 · Hebra inversa', rotate(reverse(original), 878)],
      ['A03 · Discrepancia de identidad', rotate(alternate, 330)], ['B01 · Cambios pequeños', rotate(edited, 1390)],
      ['B02 · Bloque invertido', rotate(inversion, 620)], ['B03 · Bloque duplicado', duplicate],
      ['C01 · Evidencia parcial', original.slice(830, 2380), true], ['C02 · Bases ambiguas', original.slice(0, 1270) + 'N'.repeat(46) + original.slice(1316)],
      ['C03 · Cambio compartido', rotate(original.slice(0, 1213) + mutate(original[1213]) + original.slice(1214), 108)],
    ].map(([name, sequence, partial]) => ({ name, sequence, partial, source: 'Datos sintéticos de demostración', expected: 0 }));
    const features = [
      ['Región de origen', 'misc_feature', [[0, 540], [3410, 3670]]], ['Control de señal', 'regulatory', [[820, 1120]]],
      ['Reportero de demostración', 'misc_feature', [[1120, 1550]]], ['Cassette accesorio', 'misc_feature', [[1620, 2080]]],
      ['Región de unión', 'misc_feature', [[2180, 2450]]], ['Región de lectura', 'misc_feature', [[2620, 2820]]],
    ].map(([name, type, segments]) => ({ name, type, segments }));
    return project({ format: 'synbio-construct-forensics', version: 1, name: 'Lote de demostración 07', demo: true,
      references: [{ name: 'Diseño A · Reportero', sequence: original, features, source: 'Referencia sintética' },
        { name: 'Diseño B · Reportero alternativo', sequence: alternate, features, source: 'Referencia sintética' }], samples });
  }

  return { VERSION, MAX_LENGTH, MAX_REFERENCES, MAX_SAMPLES, parse, project, normalize, compare, spans, featureImpact, run, demo, reverse, rotate, mod };
});
