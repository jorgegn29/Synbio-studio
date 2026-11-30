/* Compartido por el workbench y el proceso que ejecuta ProteinMPNN. */
(function (global) {
  'use strict';

  const Structure = global.SynBioFoldStudioStructure || require('./fold-studio-structure');
  const AA = 'ACDEFGHIKLMNPQRSTVWY';
  const BACKBONE = ['N', 'CA', 'C', 'O'];
  const MAX_FILE = 8 * 1024 * 1024;
  const MAX_RESIDUES = 1500;

  function readTemplate(pdb) {
    if (typeof pdb !== 'string' || !pdb.length || pdb.length > MAX_FILE) {
      throw new Error('Selecciona un archivo PDB de hasta 8 MiB.');
    }
    const groups = new Map();
    let omitted = 0;
    for (const residue of Structure.parseAtoms(pdb).residues) {
      if (!AA.includes(residue.aa) || !residue.backbone.CA) { omitted += 1; continue; }
      if (!groups.has(residue.pdbChain)) groups.set(residue.pdbChain, []);
      groups.get(residue.pdbChain).push({
        aa: residue.aa,
        label: `${residue.resSeq}${residue.iCode}`,
        number: residue.resSeq,
        insertion: residue.iCode,
        coordinates: BACKBONE.map((atom) => {
          const point = residue.backbone[atom];
          return point ? [point.x, point.y, point.z] : [null, null, null];
        }),
        complete: BACKBONE.every((atom) => residue.backbone[atom]),
      });
    }
    const chains = Array.from(groups, ([id, residues], index) => ({
      id, token: `c${index}`, residues, sequence: residues.map((residue) => residue.aa).join(''),
    }));
    const length = chains.reduce((total, chain) => total + chain.residues.length, 0);
    if (!length) throw new Error('El primer modelo del PDB no contiene residuos estándar con Cα.');
    if (length > MAX_RESIDUES) throw new Error(`El motor local admite hasta ${MAX_RESIDUES} residuos modelados por estructura.`);
    return { chains, length, omitted };
  }

  function createJob(pdb, options = {}) {
    const { chains } = readTemplate(pdb);
    const chain = chains.find((entry) => entry.id === options.chain);
    if (!chain) throw new Error('Elige una cadena de la estructura.');
    const { count, temperature, seed } = options;
    if (!Number.isInteger(count) || count < 1 || count > 32) throw new Error('Elige entre 1 y 32 candidatos.');
    if (!Number.isFinite(temperature) || temperature < 0.05 || temperature > 1) throw new Error('La temperatura debe estar entre 0,05 y 1.');
    if (!Number.isInteger(seed) || seed < 1 || seed > 2147483647) throw new Error('La semilla debe ser un entero positivo de hasta 2147483647.');
    const omitted = String(options.omit || '').toUpperCase().replace(/\s/g, '');
    if ([...omitted].some((aa) => !AA.includes(aa)) || new Set(omitted).size === AA.length) {
      throw new Error('Las exclusiones deben contener aminoácidos estándar y dejar al menos uno disponible.');
    }
    if (!Array.isArray(options.fixed) || options.fixed.some((index) => !Number.isInteger(index) || index < 0 || index >= chain.residues.length)) {
      throw new Error('Hay posiciones fijas fuera de la cadena seleccionada.');
    }
    const fixed = new Set(options.fixed);
    chain.residues.forEach((residue, index) => { if (!residue.complete) fixed.add(index); });
    if (fixed.size === chain.residues.length) throw new Error('Deja al menos un residuo con esqueleto completo disponible para diseño.');

    // Los identificadores internos evitan ambigüedades con cadenas vacías,
    // inserciones y huecos de numeración del archivo original.
    const entry = { name: 'template', num_of_chains: chains.length, seq: chains.map((item) => item.sequence).join('') };
    const positions = {};
    for (const item of chains) {
      entry[`seq_chain_${item.token}`] = item.sequence;
      entry[`coords_chain_${item.token}`] = Object.fromEntries(BACKBONE.map((atom, index) => [
        `${atom}_chain_${item.token}`, item.residues.map((residue) => residue.coordinates[index]),
      ]));
      positions[item.token] = item === chain ? [...fixed].map((index) => index + 1).sort((a, b) => a - b) : [];
    }
    return {
      chain, fixed, entry, positions: { template: positions },
      chainMask: { template: [[chain.token], chains.filter((item) => item !== chain).map((item) => item.token)] },
      count, temperature, seed, omit: [...new Set(omitted)].join(''),
    };
  }

  function readFasta(text) {
    const records = [];
    let record;
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith('>')) {
        record = { name: line.slice(1).trim(), sequence: '' };
        records.push(record);
      } else if (record) record.sequence += line.trim().toUpperCase();
    }
    return records;
  }

  function parseOutput(text, job) {
    const [native, ...records] = readFasta(text);
    if (native?.sequence !== job.chain.sequence || records.length !== job.count) {
      throw new Error('La salida de ProteinMPNN no coincide con la cadena o el número de candidatos solicitado.');
    }
    const score = (name, field) => {
      const match = name.match(new RegExp(`(?:^|,\\s*)${field}=([^,]+)`));
      const value = Number(match?.[1]);
      return Number.isFinite(value) ? value : null;
    };
    const candidates = records.map((record, index) => {
      if (!validSequence(record.sequence, job.chain.sequence.length)
        || [...record.sequence].some((aa, position) => job.fixed.has(position)
          ? aa !== job.chain.sequence[position] : job.omit.includes(aa))) {
        throw new Error(`El candidato ${index + 1} no respeta la longitud o las restricciones de diseño.`);
      }
      return { name: `MPNN ${index + 1}`, sequence: record.sequence, score: score(record.name, 'score'), globalScore: score(record.name, 'global_score') };
    });
    return { nativeScore: score(native.name, 'score'), candidates };
  }

  function validSequence(sequence, length) {
    return typeof sequence === 'string' && sequence.length === length && [...sequence].every((aa) => AA.includes(aa));
  }

  function differences(reference, sequence, residues) {
    return residues.flatMap((residue, index) => reference[index] === sequence[index] ? [] : [{
      index, from: reference[index], to: sequence[index], label: residue.label,
    }]);
  }

  function chainPdb(pdb, chain) {
    return pdb.split(/^ENDMDL/m, 1)[0].split(/\r?\n/)
      .filter((line) => /^(ATOM  |HETATM)/.test(line) && line.slice(21, 22).trim() === chain)
      .concat('END', '').join('\n');
  }

  const api = { AA, MAX_FILE, readTemplate, createJob, readFasta, parseOutput, validSequence, differences, chainPdb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.SynBioProteinDesign = api;
})(globalThis);
