(function (root, factory) {
  const core = root.SynBioFoldStudioCore || (typeof require === 'function' && require('./fold-studio-core.js'));
  const api = factory(core);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FoldStudioLabCore = api;
})(globalThis, function (Core) {
  'use strict';
  const keyOf = (r) => `${r.pdbChain ?? r.chain}:${r.resSeq}:${r.iCode || ''}`;
  function analyze(pdb, cutoff = 5) {
    if (pdb.length > 8 * 1024 * 1024 || !Number.isFinite(cutoff) || cutoff < 3 || cutoff > 8) throw new Error('Usa un PDB de hasta 8 MiB y un umbral entre 3 y 8 Å.');
    const ca = Core.parsePdb(pdb, { plddt: false }).residues;
    const residueIndex = new Map(ca.map((r, i) => [keyOf(r), i]));
    const chains = new Map();
    ca.forEach((r, i) => {
      const id = r.pdbChain;
      if (!chains.has(id)) chains.set(id, { id, residues: [], sequence: '', gaps: [], breaks: [], incomplete: [] });
      const chain = chains.get(id); const previous = chain.residues.at(-1);
      if (previous) {
        const before = ca[previous.index];
        const distance = Math.hypot(before.x - r.x, before.y - r.y, before.z - r.z);
        if (distance > 4.5) chain.breaks.push({ a: previous.index, b: i, distance });
        if (r.resSeq - before.resSeq > 1) chain.gaps.push({ a: before.resSeq, b: r.resSeq });
      }
      chain.residues.push({ index: i, label: `${r.aa}${r.resSeq}${r.iCode}`, number: r.resSeq, insertion: r.iCode }); chain.sequence += r.aa;
    });
    const protein = []; const ligands = new Map(); const names = new Map(); const seen = new Set();
    let models = 0; let waters = 0; let hydrogens = 0;
    for (const line of pdb.split(/\r?\n/)) {
      if (line.startsWith('MODEL ')) { models++; if (models > 1) break; }
      if (line.startsWith('ENDMDL')) break;
      if (!/^(ATOM  |HETATM)/.test(line)) continue;
      const alternate = line[16]; if (alternate && alternate !== ' ' && alternate !== 'A') continue;
      const atom = line.slice(12, 16).trim(); const residue = line.slice(17, 20).trim();
      const chain = line.slice(21, 22).trim(); const number = parseInt(line.slice(22, 26), 10); const insertion = line.slice(26, 27).trim();
      const key = `${chain}:${number}:${insertion}`;
      if (seen.has(`${key}:${atom}`)) continue;
      seen.add(`${key}:${atom}`);
      const element = line.slice(76, 78).trim().toUpperCase() || atom.replace(/^\d+/, '')[0];
      if (element === 'H' || element === 'D') { hydrogens++; continue; }
      if (['HOH', 'WAT', 'DOD'].includes(residue)) { waters++; continue; }
      const coords = [30, 38, 46].map((i) => Number.parseFloat(line.slice(i, i + 8)));
      if (!coords.every(Number.isFinite)) continue;
      const item = { x: coords[0], y: coords[1], z: coords[2], key, chain, atom, element, index: residueIndex.get(key) };
      if (Core.THREE_TO_ONE[residue]) {
        if (item.index === undefined) continue;
        protein.push(item);
        if (!names.has(key)) names.set(key, new Set()); names.get(key).add(atom);
      } else if (line.startsWith('HETATM')) {
        if (!ligands.has(key)) ligands.set(key, { key, name: residue, chain, number, insertion, atoms: [], contacts: [] });
        ligands.get(key).atoms.push(item);
      }
    }
    if (protein.length > 50000 || ca.length > 5000 || ligands.size > 500) throw new Error('El análisis admite 5.000 residuos, 50.000 átomos proteicos y 500 grupos HETATM.');
    for (const chain of chains.values()) for (const r of chain.residues) {
      const namesHere = names.get(keyOf(ca[r.index])) || new Set();
      const missing = ['N', 'CA', 'C', 'O'].filter((atom) => !namesHere.has(atom));
      if (missing.length) chain.incomplete.push({ index: r.index, missing });
    }
    const grid = new Map();
    const cell = (a) => [a.x, a.y, a.z].map((v) => Math.floor(v / cutoff));
    const gridKey = (v) => v.join(',');
    for (const a of protein) { const k = gridKey(cell(a)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(a); }
    function near(a, callback) {
      const [x, y, z] = cell(a);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        for (const b of grid.get(`${x + i},${y + j},${z + k}`) || []) {
          const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          if (d <= cutoff) callback(b, d);
        }
      }
    }
    const pairs = new Map();
    protein.forEach((a) => near(a, (b, distance) => {
      if (a.index >= b.index || a.chain === b.chain) return;
      const k = `${a.index}:${b.index}`;
      const old = pairs.get(k);
      if (!old || old.distance > distance) pairs.set(k, { a: a.index, b: b.index, distance, atomA: a.atom, atomB: b.atom });
      if (pairs.size > 100000) throw new Error('Demasiados pares de contacto para este umbral. Reduce el umbral o la estructura.');
    }));
    const interfaces = new Map();
    for (const pair of pairs.values()) {
      const a = ca[pair.a].pdbChain; const b = ca[pair.b].pdbChain;
      const ids = [a, b].sort(); const key = JSON.stringify(ids);
      if (!interfaces.has(key)) interfaces.set(key, { chains: ids, pairs: [], residues: new Set(), minimum: Infinity });
      const face = interfaces.get(key); face.pairs.push(pair); face.residues.add(pair.a); face.residues.add(pair.b); face.minimum = Math.min(face.minimum, pair.distance);
    }
    const degrees = new Map();
    for (const { a, b } of pairs.values()) { degrees.set(a, (degrees.get(a) || 0) + 1); degrees.set(b, (degrees.get(b) || 0) + 1); }
    const hotspots = [...degrees].map(([index, partners]) => ({ index, partners })).sort((a, b) => b.partners - a.partners);
    for (const ligand of ligands.values()) {
      const hits = new Map();
      for (const atom of ligand.atoms) near(atom, (b, distance) => {
        if (!hits.has(b.index) || hits.get(b.index).distance > distance) hits.set(b.index, { index: b.index, distance, ligandAtom: atom.atom, proteinAtom: b.atom });
      });
      ligand.atomCount = ligand.atoms.length; delete ligand.atoms;
      ligand.contacts = [...hits.values()].sort((a, b) => a.distance - b.distance);
    }
    return { cutoff, proteinAtoms: protein.length, waters, hydrogens, chains: [...chains.values()],
      interfaces: [...interfaces.values()].map((v) => ({ ...v, residues: [...v.residues], pairs: v.pairs.sort((a, b) => a.distance - b.distance) })).sort((a, b) => b.pairs.length - a.pairs.length),
      ligands: [...ligands.values()], hotspots, residues: ca.map((r, index) => ({ index, chain: r.pdbChain, number: r.resSeq, insertion: r.iCode, aa: r.aa })) };
  }
  function extract(pdb, chain) {
    let model = false;
    const lines = [];
    for (const line of pdb.split(/\r?\n/)) {
      if (line.startsWith('MODEL ')) { if (model) break; model = true; }
      if (line.startsWith('ENDMDL')) break;
      if (/^(ATOM  |HETATM|TER   )/.test(line) && line.slice(21, 22).trim() === chain) lines.push(line);
    }
    return lines.join('\n') + '\nEND\n';
  }
  return { analyze, extract, keyOf };
});
