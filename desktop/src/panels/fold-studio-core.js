/* ============================================================================
   SynBio Studio — Fold Studio Core (fold-studio-core.js)

   Núcleo determinista del Fold Studio. Aquí NO hay red ni DOM: solo cálculo
   real sobre coordenadas y secuencias reales. Todo lo que devuelve este
   módulo se puede reproducir y verificar con los mismos datos de entrada.

   §1  Tablas de aminoácidos (valores publicados)
   §2  Secuencia: validación, FASTA, composición
   §3  Propiedades fisicoquímicas (MW, pI, GRAVY, ε, índices)
   §4  Parser PDB (ATOM/HETATM, cadenas, B-factor)
   §5  Confianza pLDDT (bandas oficiales AlphaFold)
   §6  Geometría (radio de giro, dimensiones, mapa de contactos)
   §7  Estructura secundaria por geometría Cα (criterios P-SEA)
   §8  Informe integrado + tareas accionables
   §9  Exportación (JSON / Markdown)

   Referencias de los valores usados:
   - Masas residuales medias y agua: IUPAC / Expasy ProtParam
   - Hidropatía: Kyte & Doolittle (1982) J Mol Biol 157:105
   - pKa (conjunto EMBOSS): Rice et al. (2000) Trends Genet 16:276
   - Coeficiente de extinción: Gill & von Hippel (1989) Anal Biochem 182:319
   - Índice alifático: Ikai (1980) J Biochem 88:1895
   - Orden de contacto relativo: Plaxco et al. (1998) J Mol Biol 277:985
   - Criterios de distancia Cα: Labesse et al. (1997) P-SEA, CABIOS 13:291
   - Bandas pLDDT: Jumper et al. (2021) Nature 596:583 / AlphaFold DB
   ============================================================================ */

(function (global) {
  'use strict';

  /* ══ §1 — TABLAS DE AMINOÁCIDOS ══════════════════════════════════════════ */

  // Masa media del residuo (Da), es decir aminoácido libre menos agua.
  const RESIDUE_MASS = {
    A: 71.0788, R: 156.1875, N: 114.1038, D: 115.0886, C: 103.1388,
    E: 129.1155, Q: 128.1307, G: 57.0519, H: 137.1411, I: 113.1594,
    L: 113.1594, K: 128.1741, M: 131.1926, F: 147.1766, P: 97.1167,
    S: 87.0782, T: 101.1051, W: 186.2132, Y: 163.1760, V: 99.1326,
  };
  const WATER_MASS = 18.01528;

  // Kyte & Doolittle (1982)
  const HYDROPATHY = {
    A: 1.8, R: -4.5, N: -3.5, D: -3.5, C: 2.5, Q: -3.5, E: -3.5, G: -0.4,
    H: -3.2, I: 4.5, L: 3.8, K: -3.9, M: 1.9, F: 2.8, P: -1.6, S: -0.8,
    T: -0.7, W: -0.9, Y: -1.3, V: 4.2,
  };

  // Conjunto de pKa EMBOSS (iep)
  const PKA = {
    nTerm: 8.6, cTerm: 3.6,
    C: 8.5, D: 3.9, E: 4.1, H: 6.5, K: 10.8, R: 12.5, Y: 10.1,
  };
  const POSITIVE_RESIDUES = ['K', 'R', 'H'];
  const NEGATIVE_RESIDUES = ['D', 'E', 'C', 'Y'];

  const AA1 = 'ACDEFGHIKLMNPQRSTVWY';
  const AA_SET = new Set(AA1.split(''));

  const THREE_TO_ONE = {
    ALA: 'A', ARG: 'R', ASN: 'N', ASP: 'D', CYS: 'C', GLN: 'Q', GLU: 'E',
    GLY: 'G', HIS: 'H', ILE: 'I', LEU: 'L', LYS: 'K', MET: 'M', PHE: 'F',
    PRO: 'P', SER: 'S', THR: 'T', TRP: 'W', TYR: 'Y', VAL: 'V',
    // Variantes frecuentes en PDB
    MSE: 'M', SEC: 'U', PYL: 'O', HSD: 'H', HSE: 'H', HSP: 'H',
    CYX: 'C', CYM: 'C', HID: 'H', HIE: 'H', HIP: 'H', ASH: 'D', GLH: 'E', LYN: 'K',
  };

  const AA_NAMES = {
    A: 'Alanina', R: 'Arginina', N: 'Asparagina', D: 'Aspartato', C: 'Cisteína',
    E: 'Glutamato', Q: 'Glutamina', G: 'Glicina', H: 'Histidina', I: 'Isoleucina',
    L: 'Leucina', K: 'Lisina', M: 'Metionina', F: 'Fenilalanina', P: 'Prolina',
    S: 'Serina', T: 'Treonina', W: 'Triptófano', Y: 'Tirosina', V: 'Valina',
  };

  /* ══ §2 — SECUENCIA ══════════════════════════════════════════════════════ */

  /**
   * Limpia una entrada (texto plano o FASTA) y devuelve la secuencia proteica.
   * No corrige residuos inválidos en silencio: los reporta.
   */
  function parseSequenceInput(raw = '') {
    const text = String(raw || '');
    const lines = text.split(/\r?\n/);
    let header = '';
    const body = [];
    lines.forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('>') || trimmed.startsWith(';')) {
        if (!header) header = trimmed.replace(/^[>;]\s*/, '');
        return;
      }
      body.push(trimmed);
    });
    const joined = body.join('').replace(/[\s\d]/g, '').toUpperCase();
    const sequence = joined.replace(/\*$/, '');
    const invalid = [];
    const seen = new Set();
    sequence.split('').forEach((ch, index) => {
      if (AA_SET.has(ch)) return;
      if (seen.has(ch)) return;
      seen.add(ch);
      invalid.push({ residue: ch, position: index + 1 });
    });
    return {
      header,
      sequence,
      length: sequence.length,
      invalid,
      valid: sequence.length > 0 && invalid.length === 0,
    };
  }

  function isLikelyAccession(raw = '') {
    const value = String(raw || '').trim().toUpperCase();
    if (!value || /\s/.test(value)) return false;
    // UniProtKB accession (UniProt regex oficial)
    return /^(?:[OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9](?:[A-Z][A-Z0-9]{2}[0-9]){1,2})$/.test(value);
  }

  function isLikelyPdbId(raw = '') {
    const value = String(raw || '').trim().toUpperCase();
    return /^[0-9][A-Z0-9]{3}$/.test(value);
  }

  // Código genético estándar (NCBI tabla 1)
  const CODON_TABLE = (() => {
    const bases = 'TCAG';
    const aas = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
    const table = {};
    let i = 0;
    for (const a of bases) for (const b of bases) for (const c of bases) table[a + b + c] = aas[i++];
    return table;
  })();

  function looksLikeDna(raw = '') {
    const seq = String(raw || '').replace(/^>.*$/gm, '').replace(/[\s\d]/g, '').toUpperCase();
    return seq.length >= 30 && /^[ACGTUN]+$/.test(seq);
  }

  /**
   * Traduce una CDS a proteína. Empieza en el primer ATG si lo hay y se detiene
   * en el primer codón stop. Devuelve también avisos reales (marco, stops internos).
   */
  function translateDna(raw = '', options = {}) {
    const dna = String(raw || '').replace(/^>.*$/gm, '').replace(/[\s\d]/g, '').toUpperCase().replace(/U/g, 'T');
    const warnings = [];
    let start = 0;
    if (options.findStart !== false) {
      const atg = dna.indexOf('ATG');
      if (atg > 0) warnings.push(`Traducción iniciada en el ATG de la posición ${atg + 1}.`);
      if (atg < 0) warnings.push('No hay codón ATG: se traduce desde la posición 1.');
      start = atg >= 0 ? atg : 0;
    }
    let protein = '';
    let stoppedAt = null;
    for (let i = start; i + 3 <= dna.length; i += 3) {
      const aa = CODON_TABLE[dna.slice(i, i + 3)] || 'X';
      if (aa === '*') { stoppedAt = i + 1; break; }
      protein += aa;
    }
    if (stoppedAt == null) warnings.push('No se encontró codón stop en marco.');
    if (protein.includes('X')) warnings.push('Hay codones ambiguos (N) traducidos como X.');
    const trailing = (dna.length - start) % 3;
    if (stoppedAt == null && trailing) warnings.push(`Quedan ${trailing} nt fuera de marco al final.`);
    return { protein, start: start + 1, stopAt: stoppedAt, dnaLength: dna.length, warnings };
  }

  function toFasta(sequence = '', name = 'protein', width = 60) {
    const seq = String(sequence || '').toUpperCase();
    const lines = [`>${name}`];
    for (let i = 0; i < seq.length; i += width) lines.push(seq.slice(i, i + width));
    return `${lines.join('\n')}\n`;
  }

  function composition(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    const counts = {};
    AA1.split('').forEach((aa) => { counts[aa] = 0; });
    seq.split('').forEach((aa) => { if (counts[aa] != null) counts[aa] += 1; });
    const total = seq.length || 1;
    return AA1.split('').map((aa) => ({
      residue: aa,
      name: AA_NAMES[aa],
      count: counts[aa],
      percent: (counts[aa] / total) * 100,
    }));
  }

  /* ══ §3 — PROPIEDADES FISICOQUÍMICAS ═════════════════════════════════════ */

  function molecularWeight(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    let mass = WATER_MASS;
    for (const aa of seq) mass += RESIDUE_MASS[aa] || 0;
    return mass;
  }

  /** Carga neta a un pH dado (Henderson-Hasselbalch sobre grupos ionizables). */
  function netChargeAtPh(sequence = '', ph = 7) {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    let charge = 1 / (1 + Math.pow(10, ph - PKA.nTerm));
    charge -= 1 / (1 + Math.pow(10, PKA.cTerm - ph));
    POSITIVE_RESIDUES.forEach((aa) => {
      const n = (seq.match(new RegExp(aa, 'g')) || []).length;
      if (n) charge += n * (1 / (1 + Math.pow(10, ph - PKA[aa])));
    });
    NEGATIVE_RESIDUES.forEach((aa) => {
      const n = (seq.match(new RegExp(aa, 'g')) || []).length;
      if (n) charge -= n * (1 / (1 + Math.pow(10, PKA[aa] - ph)));
    });
    return charge;
  }

  /** pI teórico por bisección sobre la curva de carga neta. */
  function isoelectricPoint(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    let low = 0;
    let high = 14;
    let mid = 7;
    for (let i = 0; i < 100; i += 1) {
      mid = (low + high) / 2;
      const charge = netChargeAtPh(seq, mid);
      if (Math.abs(charge) < 1e-6) break;
      if (charge > 0) low = mid; else high = mid;
    }
    return mid;
  }

  function gravy(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    let sum = 0;
    let n = 0;
    for (const aa of seq) {
      if (HYDROPATHY[aa] == null) continue;
      sum += HYDROPATHY[aa];
      n += 1;
    }
    return n ? sum / n : 0;
  }

  /** Índice alifático (Ikai 1980) usando porcentajes molares. */
  function aliphaticIndex(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    const total = seq.length;
    const pct = (aa) => ((seq.match(new RegExp(aa, 'g')) || []).length / total) * 100;
    return pct('A') + 2.9 * pct('V') + 3.9 * (pct('I') + pct('L'));
  }

  function aromaticity(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    if (!seq) return 0;
    const n = (seq.match(/[FWY]/g) || []).length;
    return n / seq.length;
  }

  /** Coeficiente de extinción a 280 nm (Gill & von Hippel 1989). */
  function extinctionCoefficient(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    const w = (seq.match(/W/g) || []).length;
    const y = (seq.match(/Y/g) || []).length;
    const c = (seq.match(/C/g) || []).length;
    const reduced = w * 5500 + y * 1490;
    const cystines = Math.floor(c / 2);
    const oxidized = reduced + cystines * 125;
    const mw = molecularWeight(seq);
    return {
      reduced,
      oxidized,
      cystines,
      // A(0.1%) = ε / MW
      a280Reduced: mw ? reduced / mw : 0,
      a280Oxidized: mw ? oxidized / mw : 0,
    };
  }

  function sequenceProperties(sequence = '') {
    const seq = String(sequence || '').toUpperCase();
    const comp = composition(seq);
    const count = (aa) => (seq.match(new RegExp(aa, 'g')) || []).length;
    const negative = count('D') + count('E');
    const positive = count('K') + count('R');
    const ext = extinctionCoefficient(seq);
    return {
      length: seq.length,
      molecularWeight: molecularWeight(seq),
      isoelectricPoint: isoelectricPoint(seq),
      chargeAtPh7: netChargeAtPh(seq, 7),
      gravy: gravy(seq),
      aliphaticIndex: aliphaticIndex(seq),
      aromaticity: aromaticity(seq),
      extinction: ext,
      cysteines: count('C'),
      methionines: count('M'),
      prolines: count('P'),
      negativeResidues: negative,
      positiveResidues: positive,
      chargeBalance: positive - negative,
      composition: comp,
    };
  }

  /* ══ §4 — PARSER PDB ═════════════════════════════════════════════════════ */

  /**
   * Parsea texto PDB real. Extrae los Cα por residuo con su B-factor
   * (en modelos AlphaFold/ESMFold el B-factor ES el pLDDT por residuo).
   * Solo lee el primer MODEL para evitar mezclar conformaciones NMR.
   */
  function parsePdb(text = '', { plddt } = {}) {
    const lines = String(text || '').split(/\r?\n/);
    const residues = [];
    const chainSet = new Set();
    const seenKeys = new Set();
    let atomCount = 0;
    let modelCount = 0;
    let stop = false;

    lines.forEach((line) => {
      if (stop) return;
      const record = line.slice(0, 6);
      if (record === 'MODEL ') {
        modelCount += 1;
        return;
      }
      if (record === 'ENDMDL') {
        if (modelCount >= 1) stop = true;
        return;
      }
      if (record !== 'ATOM  ' && record !== 'HETATM') return;

      const resName = line.slice(17, 20).trim().toUpperCase();
      const aa1 = THREE_TO_ONE[resName];
      if (!aa1) return; // ligandos, agua, nucleótidos: fuera del análisis proteico

      atomCount += 1;
      const atomName = line.slice(12, 16).trim().toUpperCase();
      if (atomName !== 'CA') return;

      const altLoc = line.slice(16, 17).trim();
      if (altLoc && altLoc !== 'A') return;

      const pdbChain = line.slice(21, 22).trim();
      const chain = pdbChain || 'A';
      const resSeq = parseInt(line.slice(22, 26).trim(), 10);
      const iCode = line.slice(26, 27).trim();
      const x = parseFloat(line.slice(30, 38));
      const y = parseFloat(line.slice(38, 46));
      const z = parseFloat(line.slice(46, 54));
      const bRaw = line.slice(60, 66).trim();
      const b = bRaw === '' ? null : parseFloat(bRaw);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;

      const key = `${pdbChain}:${resSeq}:${iCode}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      chainSet.add(chain);

      residues.push({
        index: residues.length,
        chain,
        pdbChain,
        resSeq: Number.isFinite(resSeq) ? resSeq : residues.length + 1,
        iCode,
        resName,
        aa: aa1,
        x, y, z,
        b: Number.isFinite(b) ? b : null,
        atomName,
      });
    });

    const bValues = residues.map((r) => r.b).filter((v) => Number.isFinite(v));
    const hasBFactor = bValues.length === residues.length && residues.length > 0;
    const maxB = hasBFactor ? Math.max(...bValues) : 0;
    const minB = hasBFactor ? Math.min(...bValues) : 0;
    // ESM Atlas publica pLDDT en [0,1]; AlphaFold DB en [0,100].
    const fractionalPlddt = plddt !== false && hasBFactor && minB >= 0 && maxB > 0 && maxB <= 1 && (maxB - minB) > 0.001;
    if (fractionalPlddt) residues.forEach((r) => { r.b = r.b * 100; });
    const scaledB = residues.map((r) => r.b).filter((v) => Number.isFinite(v));
    const looksLikePlddt = plddt !== false && hasBFactor
      && scaledB.every((v) => v >= 0 && v <= 100)
      && (plddt === true || (Math.max(...scaledB) - Math.min(...scaledB)) > 0.01);

    return {
      residues,
      chains: [...chainSet],
      chainCount: chainSet.size,
      residueCount: residues.length,
      atomCount,
      modelCount,
      hasBFactor,
      looksLikePlddt,
      fractionalPlddt,
      sequence: residues.map((r) => r.aa).join(''),
    };
  }

  /** Huecos de numeración (residuos no resueltos) dentro de cada cadena. */
  function sequenceGaps(residues = []) {
    const gaps = [];
    for (let i = 1; i < residues.length; i += 1) {
      const prev = residues[i - 1];
      const curr = residues[i];
      if (prev.chain !== curr.chain) continue;
      const delta = curr.resSeq - prev.resSeq;
      if (delta > 1) gaps.push({ chain: curr.chain, from: prev.resSeq, to: curr.resSeq, missing: delta - 1 });
    }
    return gaps;
  }

  /* ══ §5 — CONFIANZA pLDDT ════════════════════════════════════════════════ */

  // Bandas oficiales de AlphaFold DB
  const PLDDT_BANDS = [
    { id: 'veryHigh', label: 'Muy alta', min: 90, max: 100, color: '#0053D6', note: 'Backbone muy fiable; también cadenas laterales.' },
    { id: 'confident', label: 'Confiable', min: 70, max: 90, color: '#65CBF3', note: 'Backbone fiable; cadenas laterales con reservas.' },
    { id: 'low', label: 'Baja', min: 50, max: 70, color: '#FFDB13', note: 'Tratar con cautela; topología local dudosa.' },
    { id: 'veryLow', label: 'Muy baja', min: 0, max: 50, color: '#FF7D45', note: 'Posible región desordenada o sin estructura definida.' },
  ];

  function bandFor(value) {
    if (!Number.isFinite(value)) return null;
    if (value >= 90) return PLDDT_BANDS[0];
    if (value >= 70) return PLDDT_BANDS[1];
    if (value >= 50) return PLDDT_BANDS[2];
    return PLDDT_BANDS[3];
  }

  function median(values = []) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function confidenceProfile(residues = []) {
    const values = residues.map((r) => r.b).filter((v) => Number.isFinite(v));
    if (!values.length) {
      return { available: false, mean: 0, median: 0, min: 0, max: 0, bands: [], lowSegments: [], profile: [] };
    }
    const counts = { veryHigh: 0, confident: 0, low: 0, veryLow: 0 };
    residues.forEach((r) => {
      const band = bandFor(r.b);
      if (band) counts[band.id] += 1;
    });
    const total = values.length;
    const bands = PLDDT_BANDS.map((band) => ({
      ...band,
      count: counts[band.id],
      percent: (counts[band.id] / total) * 100,
    }));

    // Tramos contiguos de baja confianza (<70) con al menos 5 residuos
    const lowSegments = [];
    let run = null;
    residues.forEach((r) => {
      const isLow = Number.isFinite(r.b) && r.b < 70;
      if (isLow) {
        if (!run) run = { chain: r.chain, start: r.resSeq, end: r.resSeq, values: [r.b] };
        else { run.end = r.resSeq; run.values.push(r.b); }
      } else if (run) {
        if (run.values.length >= 5) lowSegments.push(run);
        run = null;
      }
    });
    if (run && run.values.length >= 5) lowSegments.push(run);

    return {
      available: true,
      mean: values.reduce((a, b) => a + b, 0) / total,
      median: median(values),
      min: Math.min(...values),
      max: Math.max(...values),
      bands,
      lowSegments: lowSegments.map((seg) => ({
        chain: seg.chain,
        start: seg.start,
        end: seg.end,
        length: seg.values.length,
        mean: seg.values.reduce((a, b) => a + b, 0) / seg.values.length,
      })),
      profile: residues.map((r) => ({ resSeq: r.resSeq, aa: r.aa, value: r.b, band: bandFor(r.b)?.id || null })),
    };
  }

  /* ══ §6 — GEOMETRÍA ══════════════════════════════════════════════════════ */

  function centroid(residues = []) {
    if (!residues.length) return { x: 0, y: 0, z: 0 };
    const sum = residues.reduce((acc, r) => ({ x: acc.x + r.x, y: acc.y + r.y, z: acc.z + r.z }), { x: 0, y: 0, z: 0 });
    return { x: sum.x / residues.length, y: sum.y / residues.length, z: sum.z / residues.length };
  }

  /** Radio de giro: Rg = sqrt( (1/N) Σ |ri - rcom|² ) sobre Cα. */
  function radiusOfGyration(residues = []) {
    if (!residues.length) return 0;
    const c = centroid(residues);
    const sumSq = residues.reduce((acc, r) => {
      const dx = r.x - c.x;
      const dy = r.y - c.y;
      const dz = r.z - c.z;
      return acc + dx * dx + dy * dy + dz * dz;
    }, 0);
    return Math.sqrt(sumSq / residues.length);
  }

  function distance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  function dimensions(residues = []) {
    if (!residues.length) return { x: 0, y: 0, z: 0, maxSpan: 0 };
    const xs = residues.map((r) => r.x);
    const ys = residues.map((r) => r.y);
    const zs = residues.map((r) => r.z);
    const box = {
      x: Math.max(...xs) - Math.min(...xs),
      y: Math.max(...ys) - Math.min(...ys),
      z: Math.max(...zs) - Math.min(...zs),
    };
    let maxSpan = 0;
    // Diámetro aproximado sobre los extremos del eje mayor
    for (let i = 0; i < residues.length; i += 1) {
      for (let j = i + 1; j < residues.length; j += 1) {
        const d = distance(residues[i], residues[j]);
        if (d > maxSpan) maxSpan = d;
      }
      if (residues.length > 600) break; // cota de coste en proteínas muy grandes
    }
    return { ...box, maxSpan };
  }

  /**
   * Mapa de contactos Cα–Cα y orden de contacto relativo (Plaxco 1998).
   * cutoff por defecto 8 Å, separación mínima en secuencia de 3 residuos.
   */
  function contactMap(residues = [], cutoff = 8, minSeparation = 3) {
    const contacts = [];
    let separationSum = 0;
    for (let i = 0; i < residues.length; i += 1) {
      for (let j = i + minSeparation; j < residues.length; j += 1) {
        if (residues[i].chain !== residues[j].chain) continue;
        const d = distance(residues[i], residues[j]);
        if (d > cutoff) continue;
        contacts.push({ i, j, iRes: residues[i].resSeq, jRes: residues[j].resSeq, distance: d });
        separationSum += (j - i);
      }
    }
    const perResidue = residues.map(() => 0);
    contacts.forEach((c) => { perResidue[c.i] += 1; perResidue[c.j] += 1; });
    const L = residues.length || 1;
    const N = contacts.length || 1;
    return {
      cutoff,
      minSeparation,
      count: contacts.length,
      contacts,
      perResidue,
      contactsPerResidue: contacts.length / L,
      absoluteContactOrder: separationSum / N,
      relativeContactOrder: separationSum / (N * L),
    };
  }

  /** Pares Cα dentro del radio, incluidas interfaces. Cada par aparece una vez. */
  function spatialContacts(residues, cutoff = 12, minSeparation = 3) {
    const cells = new Map();
    const positions = new Map();
    const contacts = [];
    const maxSquared = cutoff ** 2;
    residues.forEach((residue, j) => {
      const chain = residue.pdbChain ?? residue.chain;
      const ordinal = positions.get(chain) ?? 0;
      positions.set(chain, ordinal + 1);
      const x = Math.floor(residue.x / cutoff);
      const y = Math.floor(residue.y / cutoff);
      const z = Math.floor(residue.z / cutoff);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const neighbors = cells.get(`${x + dx},${y + dy},${z + dz}`) || [];
            for (const { index: i, ordinal: previousOrdinal, chain: previousChain } of neighbors) {
              const interChain = chain !== previousChain;
              if (!interChain && ordinal - previousOrdinal < minSeparation) continue;
              const other = residues[i];
              const squared = (residue.x - other.x) ** 2 + (residue.y - other.y) ** 2 + (residue.z - other.z) ** 2;
              if (squared <= maxSquared) contacts.push({ i, j, distance: Math.sqrt(squared), interChain });
            }
          }
        }
      }
      const key = `${x},${y},${z}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ index: j, ordinal, chain });
    });
    return contacts;
  }

  /* ══ §7 — ESTRUCTURA SECUNDARIA POR GEOMETRÍA Cα ═════════════════════════ */

  /**
   * Asignación por distancias Cα(i,i+2/3/4) según criterios P-SEA
   * (Labesse 1997). Es una ESTIMACIÓN geométrica, no DSSP: no usa
   * puentes de hidrógeno ni átomos de backbone completos.
   */
  function secondaryStructure(residues = []) {
    const n = residues.length;
    const assignment = new Array(n).fill('C');
    if (n < 5) {
      return { assignment: assignment.join(''), helixFraction: 0, sheetFraction: 0, coilFraction: 1, segments: [], method: 'P-SEA (Cα)' };
    }

    const d = (i, k) => {
      const a = residues[i];
      const b = residues[i + k];
      if (!a || !b || a.chain !== b.chain) return NaN;
      return distance(a, b);
    };

    const inRange = (value, target, tol) => Number.isFinite(value) && Math.abs(value - target) <= tol;

    for (let i = 0; i + 4 < n; i += 1) {
      const d2 = d(i, 2);
      const d3 = d(i, 3);
      const d4 = d(i, 4);
      const helix = inRange(d2, 5.5, 0.5) && inRange(d3, 5.3, 0.5) && inRange(d4, 6.4, 0.6);
      const strand = inRange(d2, 6.7, 0.6) && inRange(d3, 9.9, 0.9) && inRange(d4, 12.4, 1.1);
      if (helix) for (let k = i; k <= i + 4; k += 1) assignment[k] = 'H';
      else if (strand) for (let k = i; k <= i + 4; k += 1) { if (assignment[k] !== 'H') assignment[k] = 'E'; }
    }

    // Limpieza: hélices < 4 y hebras < 3 no se sostienen
    const clean = assignment.slice();
    const purge = (code, minLen) => {
      let start = -1;
      for (let i = 0; i <= n; i += 1) {
        if (i < n && clean[i] === code) {
          if (start === -1) start = i;
        } else if (start !== -1) {
          if (i - start < minLen) for (let k = start; k < i; k += 1) clean[k] = 'C';
          start = -1;
        }
      }
    };
    purge('H', 4);
    purge('E', 3);

    const segments = [];
    let current = null;
    clean.forEach((code, i) => {
      if (code === 'C') {
        if (current) { segments.push(current); current = null; }
        return;
      }
      if (current && current.type === code && residues[i].chain === current.chain) {
        current.end = residues[i].resSeq;
        current.length += 1;
        return;
      }
      if (current) segments.push(current);
      current = { type: code, chain: residues[i].chain, start: residues[i].resSeq, end: residues[i].resSeq, length: 1 };
    });
    if (current) segments.push(current);

    const helixCount = clean.filter((c) => c === 'H').length;
    const sheetCount = clean.filter((c) => c === 'E').length;
    return {
      assignment: clean.join(''),
      helixFraction: helixCount / n,
      sheetFraction: sheetCount / n,
      coilFraction: (n - helixCount - sheetCount) / n,
      helixCount,
      sheetCount,
      segments,
      method: 'P-SEA (geometría Cα)',
    };
  }

  /** Clasificación de plegamiento a partir de las fracciones H/E. */
  function foldClass(ss) {
    const h = (ss?.helixFraction || 0) * 100;
    const e = (ss?.sheetFraction || 0) * 100;
    if (h < 10 && e < 10) return { id: 'irregular', label: 'Irregular / desordenado', detail: 'Sin hélices ni hebras consistentes en la geometría Cα.' };
    if (h >= 25 && e < 10) return { id: 'alpha', label: 'Todo α', detail: 'Dominado por hélices α.' };
    if (e >= 20 && h < 10) return { id: 'beta', label: 'Todo β', detail: 'Dominado por hebras β (barril o sándwich).' };
    if (h >= 15 && e >= 15) return { id: 'alpha-beta', label: 'α/β mixto', detail: 'Hélices y hebras combinadas.' };
    return { id: 'mixed', label: 'Mixto', detail: 'Contenido secundario moderado.' };
  }

  /* ══ §8 — INFORME INTEGRADO + TAREAS ═════════════════════════════════════ */

  /**
   * Tareas accionables derivadas SOLO de los números calculados.
   * Son guía de diseño in silico, no protocolo de laboratorio.
   */
  function buildTasks(report) {
    const tasks = [];
    const conf = report.confidence;
    const props = report.properties;
    const ss = report.secondaryStructure;

    if (conf?.available) {
      if (conf.mean >= 90) {
        tasks.push({ id: 'conf-high', priority: 'info', title: 'Modelo muy fiable', detail: `pLDDT medio ${conf.mean.toFixed(1)}. Sirve como base para docking o diseño de mutantes.`, action: 'none' });
      } else if (conf.mean >= 70) {
        tasks.push({ id: 'conf-ok', priority: 'info', title: 'Modelo confiable en backbone', detail: `pLDDT medio ${conf.mean.toFixed(1)}. Usa el backbone con confianza y las cadenas laterales con reservas.`, action: 'none' });
      } else {
        tasks.push({ id: 'conf-low', priority: 'warning', title: 'Confianza global baja', detail: `pLDDT medio ${conf.mean.toFixed(1)} (<70). No lo uses como estructura de referencia: valida con homólogo experimental si existe.`, action: 'search-pdb' });
      }
      conf.lowSegments.slice(0, 4).forEach((seg, i) => {
        tasks.push({
          id: `disorder-${i}`,
          priority: 'warning',
          title: `Región poco estructurada ${seg.start}–${seg.end}`,
          detail: `${seg.length} residuos con pLDDT medio ${seg.mean.toFixed(1)}. Suele indicar loop flexible, extremo desordenado o linker. Considera truncar o rediseñar si estorba.`,
          action: 'focus-region',
          region: { start: seg.start, end: seg.end },
        });
      });
    } else {
      tasks.push({ id: 'no-plddt', priority: 'info', title: 'Sin pLDDT en el archivo', detail: 'Esta estructura no trae confianza por residuo (típico de estructuras experimentales). Las métricas geométricas sí son válidas.', action: 'none' });
    }

    if (props) {
      if (props.cysteines >= 2) {
        tasks.push({
          id: 'cys',
          priority: 'warning',
          title: `${props.cysteines} cisteínas: revisa puentes disulfuro`,
          detail: 'El citoplasma de E. coli es reductor y no forma disulfuros estables. Si la proteína los necesita, valora exportarla a periplasma o usar cepas tipo SHuffle/Origami.',
          action: 'none',
        });
      }
      if (props.gravy > 0) {
        tasks.push({
          id: 'gravy',
          priority: 'warning',
          title: 'Hidrofobicidad media positiva',
          detail: `GRAVY ${props.gravy.toFixed(3)}. Riesgo de agregación o cuerpos de inclusión: revisa solubilidad, etiquetas de fusión o expresión a baja temperatura.`,
          action: 'none',
        });
      }
      if (props.extinction.reduced === 0) {
        tasks.push({
          id: 'no-ext',
          priority: 'info',
          title: 'Sin Trp ni Tyr: A280 no sirve',
          detail: 'El coeficiente de extinción a 280 nm es 0. Cuantifica por Bradford/BCA en lugar de absorbancia a 280 nm.',
          action: 'none',
        });
      }
      if (props.isoelectricPoint > 6.5 && props.isoelectricPoint < 7.5) {
        tasks.push({
          id: 'pi-neutral',
          priority: 'warning',
          title: 'pI cerca de pH neutro',
          detail: `pI teórico ${props.isoelectricPoint.toFixed(2)}. A pH fisiológico la carga neta es casi nula: baja solubilidad y mala separación en IEX. Ajusta el tampón.`,
          action: 'none',
        });
      }
    }

    if (ss) {
      const cls = report.foldClass;
      tasks.push({
        id: 'fold',
        priority: 'info',
        title: `Plegamiento: ${cls.label}`,
        detail: `${(ss.helixFraction * 100).toFixed(1)}% hélice y ${(ss.sheetFraction * 100).toFixed(1)}% hebra por geometría Cα (${ss.method}). ${cls.detail}`,
        action: 'none',
      });
    }

    if (report.geometry?.relativeContactOrder > 0.2) {
      tasks.push({
        id: 'rco',
        priority: 'info',
        title: 'Orden de contacto relativo alto',
        detail: `RCO ${report.geometry.relativeContactOrder.toFixed(3)}: muchos contactos de largo alcance, plegamiento típicamente más lento (Plaxco 1998).`,
        action: 'none',
      });
    }

    if (report.gaps?.length) {
      tasks.push({
        id: 'gaps',
        priority: 'warning',
        title: `${report.gaps.length} hueco(s) en la cadena`,
        detail: 'Hay residuos no resueltos en la numeración. Habitual en estructuras cristalográficas; tenlo en cuenta al medir distancias.',
        action: 'none',
      });
    }

    const deep = report.deep;
    if (deep) {
      if (deep.pockets?.length) {
        const top = deep.pockets[0];
        tasks.push({
          id: 'pocket-top',
          priority: 'info',
          title: `Bolsillo principal ${top.id}: ${top.volume.toFixed(0)} Å³ (${top.liningCount} residuos)`,
          detail: `Cavidad detectada por criterio geométrico LIGSITE. Hidropatía media ${top.hydropathy.toFixed(2)}. Candidata a sitio activo, cromóforo o unión de ligando.`,
          action: 'focus-residues',
          residues: top.liningResidues.map((r) => r.resSeq),
        });
      }
      if (deep.disulfides?.formed?.length) {
        tasks.push({
          id: 'ss-formed',
          priority: 'warning',
          title: `${deep.disulfides.formed.length} puente(s) disulfuro formado(s) en las coordenadas`,
          detail: `Pares: ${deep.disulfides.formed.map((d) => `Cys${d.resA}–Cys${d.resB} (${(d.distanceSG || d.distanceCA).toFixed(2)} Å)`).join(', ')}. Requiere ambiente oxidante (periplasma o cepa SHuffle).`,
          action: 'focus-residues',
          residues: deep.disulfides.formed.flatMap((d) => [d.resA, d.resB]),
        });
      }
      if (deep.disulfides?.candidates?.length) {
        const best = deep.disulfides.candidates[0];
        tasks.push({
          id: 'ss-design',
          priority: 'info',
          title: `Termoestabilización sugerida: ${best.mutation}`,
          detail: `Cβ–Cβ ${best.distanceCB.toFixed(2)} Å, Cα–Cα ${best.distanceCA.toFixed(2)} Å (separación ${best.separation} aa, score ${best.score}/100). Candidato geométrico para introducir un puente disulfuro de novo.`,
          action: 'focus-residues',
          residues: [best.resA, best.resB],
        });
      }
      if (deep.engineering?.nTermTrim || deep.engineering?.cTermTrim) {
        const parts = [];
        if (deep.engineering.nTermTrim) parts.push(`N-terminal ${deep.engineering.nTermTrim.from}–${deep.engineering.nTermTrim.to} (${deep.engineering.nTermTrim.length} aa)`);
        if (deep.engineering.cTermTrim) parts.push(`C-terminal ${deep.engineering.cTermTrim.from}–${deep.engineering.cTermTrim.to} (${deep.engineering.cTermTrim.length} aa)`);
        const reg = deep.engineering.nTermTrim || deep.engineering.cTermTrim;
        tasks.push({
          id: 'trim-tails',
          priority: 'info',
          title: `Cola(s) flexible(s) truncable(s): ${parts.join(' · ')}`,
          detail: 'Extremos en coil y expuestos al disolvente. Truncarlos suele mejorar cristalización, solubilidad o fusión a otra proteína.',
          action: 'focus-region',
          region: { start: reg.from, end: reg.to },
        });
      }
      if (deep.engineering?.surfacePatches?.length) {
        const patch = deep.engineering.surfacePatches[0];
        tasks.push({
          id: 'hydro-patch',
          priority: 'warning',
          title: `Parche hidrofóbico expuesto (${patch.size} residuos, ${patch.area.toFixed(0)} Å²)`,
          detail: `Residuos ${patch.residues.join(', ')} en superficie. Punto propenso a agregación; considera mutar uno a polar cargado (Lys/Glu) si ves cuerpos de inclusión.`,
          action: 'focus-region',
          region: { start: patch.start, end: patch.end },
        });
      }
      if (deep.ramachandran?.outliers?.length > Math.max(2, report.structure.residueCount * 0.02)) {
        tasks.push({
          id: 'rama-outliers',
          priority: 'warning',
          title: `${deep.ramachandran.outliers.length} residuos fuera de región en Ramachandran`,
          detail: `${(deep.ramachandran.favoredFraction * 100).toFixed(1)}% en región favorecida. Revisa torsiones antes de usar el modelo para diseño fino.`,
          action: 'focus-residues',
          residues: deep.ramachandran.outliers.slice(0, 8).map((o) => o.resSeq),
        });
      }
      if (deep.clashes?.clashScore > 15) {
        tasks.push({
          id: 'clashes',
          priority: 'warning',
          title: `Choques estéricos elevados (clashscore ${deep.clashes.clashScore.toFixed(1)})`,
          detail: `${deep.clashes.count} solapamientos ≥ 0.45 Å entre átomos pesados. Conviene relajar las cadenas laterales antes de hacer docking.`,
          action: 'none',
        });
      }
    }

    return tasks;
  }

  /**
   * Analiza una estructura real y devuelve el informe completo.
   * @param {object} input
   * @param {string} input.pdbText  Texto PDB real (AlphaFold, ESMFold o RCSB)
   * @param {string} [input.sequence] Secuencia de referencia, si se conoce
   * @param {object} [input.meta]   Procedencia (fuente, id, url…)
   */
  function analyzeStructure(input = {}) {
    const knownPrediction = ['alphafold', 'esmfold'].includes(input.meta?.source);
    const plddt = input.plddt ?? (input.meta?.source === 'rcsb' ? false : knownPrediction || undefined);
    const parsed = parsePdb(input.pdbText || '', { plddt });
    if (!parsed.residueCount) {
      return { ok: false, error: 'No se encontraron carbonos alfa en el archivo. ¿Es un PDB de proteína válido?', parsed };
    }
    const residues = parsed.residues;
    const structureSequence = parsed.sequence;
    const referenceSequence = String(input.sequence || '').toUpperCase();
    const confidence = confidenceProfile(plddt !== undefined && !parsed.looksLikePlddt ? [] : residues);
    const contacts = contactMap(residues);
    const Struct = global.SynBioFoldStudioStructure
      || (typeof require === 'function' ? (() => { try { return require('./fold-studio-structure.js'); } catch (_) { return null; } })() : null);
    const deep = Struct?.analyzeDeepStructure
      ? Struct.analyzeDeepStructure(input.pdbText || '', contacts.contacts, { usePlddt: plddt === undefined || parsed.looksLikePlddt })
      : null;
    const ss = (deep?.dssp && deep.dssp.hbondCount > 0) ? deep.dssp : secondaryStructure(residues);
    const dims = dimensions(residues);
    const props = sequenceProperties(referenceSequence || structureSequence);
    const gaps = sequenceGaps(residues);

    const report = {
      ok: true,
      meta: {
        source: input.meta?.source || 'local',
        sourceLabel: input.meta?.sourceLabel || 'Archivo local',
        id: input.meta?.id || '',
        url: input.meta?.url || '',
        organism: input.meta?.organism || '',
        description: input.meta?.description || '',
        analyzedAt: new Date().toISOString(),
      },
      structure: {
        residueCount: parsed.residueCount,
        atomCount: parsed.atomCount,
        chains: parsed.chains,
        chainCount: parsed.chainCount,
        modelCount: parsed.modelCount,
        sequence: structureSequence,
        hasPlddt: parsed.looksLikePlddt,
        fractionalPlddt: parsed.fractionalPlddt,
      },
      sequenceMatch: referenceSequence
        ? {
          reference: referenceSequence.length,
          modelled: structureSequence.length,
          identical: referenceSequence === structureSequence,
          coverage: referenceSequence.length ? structureSequence.length / referenceSequence.length : 0,
        }
        : null,
      confidence,
      secondaryStructure: ss,
      geometry: {
        radiusOfGyration: radiusOfGyration(residues),
        boundingBox: dims,
        maxSpan: dims.maxSpan,
        contactCount: contacts.count,
        contactsPerResidue: contacts.contactsPerResidue,
        absoluteContactOrder: contacts.absoluteContactOrder,
        relativeContactOrder: contacts.relativeContactOrder,
        contactsPerResidueProfile: contacts.perResidue,
        contacts: contacts.contacts,
      },
      properties: props,
      gaps,
      deep,
    };
    report.foldClass = foldClass(ss);
    report.tasks = buildTasks(report);
    if (input.includeExplorer) report.explorer = { residues, contacts: spatialContacts(residues) };
    return report;
  }

  /* ══ §9 — EXPORTACIÓN ════════════════════════════════════════════════════ */

  function reportToJson(report) {
    if (!report?.ok) return JSON.stringify({ ok: false }, null, 2);
    const slim = {
      meta: report.meta,
      structure: { ...report.structure },
      sequenceMatch: report.sequenceMatch,
      foldClass: report.foldClass,
      confidence: report.confidence?.available
        ? {
          mean: report.confidence.mean,
          median: report.confidence.median,
          min: report.confidence.min,
          max: report.confidence.max,
          bands: report.confidence.bands.map(({ id, label, count, percent }) => ({ id, label, count, percent })),
          lowSegments: report.confidence.lowSegments,
        }
        : { available: false },
      secondaryStructure: {
        method: report.secondaryStructure.method,
        helixFraction: report.secondaryStructure.helixFraction,
        sheetFraction: report.secondaryStructure.sheetFraction,
        coilFraction: report.secondaryStructure.coilFraction,
        segments: report.secondaryStructure.segments,
      },
      geometry: {
        radiusOfGyration: report.geometry.radiusOfGyration,
        maxSpan: report.geometry.maxSpan,
        contactCount: report.geometry.contactCount,
        relativeContactOrder: report.geometry.relativeContactOrder,
      },
      properties: {
        length: report.properties.length,
        molecularWeight: report.properties.molecularWeight,
        isoelectricPoint: report.properties.isoelectricPoint,
        gravy: report.properties.gravy,
        aliphaticIndex: report.properties.aliphaticIndex,
        aromaticity: report.properties.aromaticity,
        extinction: report.properties.extinction,
        cysteines: report.properties.cysteines,
        chargeAtPh7: report.properties.chargeAtPh7,
      },
      tasks: report.tasks,
      disclaimer: 'Predicción computacional. No sustituye estructura experimental ni validación de laboratorio.',
    };
    return JSON.stringify(slim, null, 2);
  }

  function reportToMarkdown(report) {
    if (!report?.ok) return '# Fold Studio\n\nSin informe disponible.\n';
    const c = report.confidence;
    const p = report.properties;
    const ss = report.secondaryStructure;
    const lines = [
      `# Fold Studio — ${report.meta.id || 'estructura'}`,
      '',
      `- **Fuente:** ${report.meta.sourceLabel}${report.meta.url ? ` (${report.meta.url})` : ''}`,
      `- **Organismo:** ${report.meta.organism || 'no especificado'}`,
      `- **Residuos modelados:** ${report.structure.residueCount} en ${report.structure.chainCount} cadena(s)`,
      `- **Plegamiento:** ${report.foldClass.label}`,
      '',
      '## Confianza',
      c.available
        ? `pLDDT medio **${c.mean.toFixed(1)}** (mediana ${c.median.toFixed(1)}, rango ${c.min.toFixed(1)}–${c.max.toFixed(1)})`
        : 'El archivo no incluye pLDDT por residuo.',
      '',
    ];
    if (c.available) {
      lines.push('| Banda | Residuos | % |', '|---|---|---|');
      c.bands.forEach((b) => lines.push(`| ${b.label} (${b.min}-${b.max}) | ${b.count} | ${b.percent.toFixed(1)}% |`));
      lines.push('');
      if (c.lowSegments.length) {
        lines.push('**Regiones de baja confianza:**');
        c.lowSegments.forEach((s) => lines.push(`- ${s.chain}:${s.start}–${s.end} (${s.length} aa, pLDDT ${s.mean.toFixed(1)})`));
        lines.push('');
      }
    }
    lines.push(
      '## Estructura secundaria',
      `Método: ${ss.method}`,
      '',
      `- Hélice: ${(ss.helixFraction * 100).toFixed(1)}%`,
      `- Hebra: ${(ss.sheetFraction * 100).toFixed(1)}%`,
      `- Loop/coil: ${(ss.coilFraction * 100).toFixed(1)}%`,
      '',
      '## Geometría',
      `- Radio de giro: ${report.geometry.radiusOfGyration.toFixed(2)} Å`,
      `- Dimensión máxima: ${report.geometry.maxSpan.toFixed(2)} Å`,
      `- Contactos Cα (8 Å): ${report.geometry.contactCount}`,
      `- Orden de contacto relativo: ${report.geometry.relativeContactOrder.toFixed(4)}`,
      '',
      '## Propiedades de secuencia',
      `- Longitud: ${p.length} aa`,
      `- Masa molecular: ${(p.molecularWeight / 1000).toFixed(2)} kDa`,
      `- pI teórico: ${p.isoelectricPoint.toFixed(2)}`,
      `- Carga neta a pH 7: ${p.chargeAtPh7.toFixed(2)}`,
      `- GRAVY: ${p.gravy.toFixed(3)}`,
      `- Índice alifático: ${p.aliphaticIndex.toFixed(1)}`,
      `- ε280 (reducido): ${p.extinction.reduced} M⁻¹cm⁻¹`,
      `- Cisteínas: ${p.cysteines}`,
      '',
      '## Tareas sugeridas',
    );
    report.tasks.forEach((t) => lines.push(`- **${t.title}** — ${t.detail}`));
    lines.push('', '---', '_Predicción computacional. No sustituye estructura experimental ni validación de laboratorio._', '');
    return lines.join('\n');
  }

  /* ══ API ═════════════════════════════════════════════════════════════════ */

  const api = {
    RESIDUE_MASS,
    HYDROPATHY,
    PKA,
    THREE_TO_ONE,
    AA_NAMES,
    PLDDT_BANDS,
    parseSequenceInput,
    isLikelyAccession,
    isLikelyPdbId,
    looksLikeDna,
    translateDna,
    toFasta,
    composition,
    molecularWeight,
    netChargeAtPh,
    isoelectricPoint,
    gravy,
    aliphaticIndex,
    aromaticity,
    extinctionCoefficient,
    sequenceProperties,
    parsePdb,
    sequenceGaps,
    bandFor,
    confidenceProfile,
    centroid,
    radiusOfGyration,
    distance,
    dimensions,
    contactMap,
    spatialContacts,
    secondaryStructure,
    foldClass,
    buildTasks,
    analyzeStructure,
    reportToJson,
    reportToMarkdown,
  };

  global.SynBioFoldStudioCore = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
