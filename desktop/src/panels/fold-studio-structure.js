/* ============================================================================
   SynBio Studio — Fold Studio Structural Biology (fold-studio-structure.js)

   Algoritmos reales sobre coordenadas atómicas completas (no solo Cα):
   §1  Parser de todos los átomos (N, Cα, C, O, Cβ, Sγ, Nζ, Oδ, Oε…)
   §2  Ángulos diedros φ/ψ/ω, enlaces cis y regiones de Ramachandran
   §3  Puentes de hidrógeno de backbone y estructura secundaria DSSP
        (Kabsch & Sander 1983, Biopolymers 22:2577)
   §4  Superficie accesible al disolvente SASA por residuo
        (Shrake & Rupley 1973, J Mol Biol 79:351; radios de Bondi;
         escala máxima de Tien et al. 2013 PLoS ONE 8:e80635)
   §5  Interacciones químicas reales: disulfuros, candidatos a disulfuro
        (Craig & Dombkowski 2013), puentes salinos, núcleo hidrofóbico y
        choques estéricos
   §6  Detección geométrica de cavidades / bolsillos (criterio LIGSITE
        proteína-disolvente-proteína, Hendlich et al. 1997)
   §7  Dominios compactos, bisagras, sitios de corte para fusión/truncado y
        parches hidrofóbicos de superficie
   §8  Superposición estructural 3D (rotación óptima de Kabsch por Jacobi,
        RMSD y TM-score de Zhang & Skolnick 2004)
   ============================================================================ */

(function (global) {
  'use strict';

  const Core = global.SynBioFoldStudioCore
    || (typeof require === 'function' ? require('./fold-studio-core.js') : null);

  // Radios de van der Waals de Bondi (Å) y sonda de agua (1.4 Å).
  const VDW_RADIUS = { C: 1.70, N: 1.55, O: 1.52, S: 1.80, P: 1.80, SE: 1.90, H: 1.20 };
  const WATER_PROBE = 1.4;

  // SASA máxima de cada residuo en tripéptido Gly-X-Gly (Tien et al. 2013, Å²).
  const MAX_SASA = {
    A: 129, R: 274, N: 195, D: 193, C: 167, E: 223, Q: 225, G: 104, H: 224, I: 197,
    L: 201, K: 236, M: 224, F: 240, P: 159, S: 155, T: 172, W: 285, Y: 263, V: 174,
  };

  /* ══ §1 — PARSER DE TODOS LOS ÁTOMOS ═════════════════════════════════════ */

  function inferElement(atomName, rawElem) {
    const clean = String(rawElem || '').trim().toUpperCase();
    if (clean && VDW_RADIUS[clean]) return clean;
    const stripped = String(atomName || '').replace(/[0-9]/g, '').trim().toUpperCase();
    return stripped.slice(0, 1) || 'C';
  }

  /**
   * Lee todos los átomos pesados del primer MODEL. Agrupa por residuo y
   * guarda accesos directos a N, CA, C, O, CB y SG para la geometría fina.
   */
  function parseAtoms(pdbText = '') {
    const threeToOne = Core?.THREE_TO_ONE || {};
    const lines = String(pdbText || '').split(/\r?\n/);
    const residues = [];
    const byKey = new Map();
    const atoms = [];
    let modelCount = 0;
    let stop = false;

    lines.forEach((line) => {
      if (stop) return;
      const rec = line.slice(0, 6);
      if (rec === 'MODEL ') { modelCount += 1; return; }
      if (rec === 'ENDMDL') { if (modelCount >= 1) stop = true; return; }
      if (rec !== 'ATOM  ' && rec !== 'HETATM') return;

      const resName = line.slice(17, 20).trim().toUpperCase();
      const aa = threeToOne[resName];
      if (!aa) return;

      const alt = line.slice(16, 17).trim();
      if (alt && alt !== 'A') return;

      const atomName = line.slice(12, 16).trim().toUpperCase();
      const elem = inferElement(atomName, line.slice(76, 78));
      if (elem === 'H' || atomName.startsWith('H')) return; // solo átomos pesados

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
      let res = byKey.get(key);
      if (!res) {
        res = {
          index: residues.length,
          chain,
          pdbChain,
          resSeq: Number.isFinite(resSeq) ? resSeq : residues.length + 1,
          iCode,
          resName,
          aa,
          atoms: [],
          backbone: {},
          b: null,
        };
        byKey.set(key, res);
        residues.push(res);
      }

      const atom = {
        index: atoms.length,
        resIndex: res.index,
        chain,
        resSeq: res.resSeq,
        resName,
        aa,
        name: atomName,
        elem,
        radius: VDW_RADIUS[elem] || 1.70,
        x, y, z,
        b: Number.isFinite(b) ? b : null,
      };
      atoms.push(atom);
      res.atoms.push(atom);
      if (['N', 'CA', 'C', 'O', 'CB', 'SG'].includes(atomName)) res.backbone[atomName] = atom;
      if (atomName === 'CA') {
        res.x = x; res.y = y; res.z = z; res.b = atom.b;
      }
    });

    // Si algún residuo no trajo CA, usa su centroide
    residues.forEach((r) => {
      if (Number.isFinite(r.x)) return;
      const n = r.atoms.length || 1;
      r.x = r.atoms.reduce((s, a) => s + a.x, 0) / n;
      r.y = r.atoms.reduce((s, a) => s + a.y, 0) / n;
      r.z = r.atoms.reduce((s, a) => s + a.z, 0) / n;
    });

    // Normaliza pLDDT en escala 0-1 (ESM Atlas)
    const bs = residues.map((r) => r.b).filter(Number.isFinite);
    if (bs.length && Math.min(...bs) >= 0 && Math.max(...bs) <= 1 && (Math.max(...bs) - Math.min(...bs)) > 0.001) {
      residues.forEach((r) => { if (Number.isFinite(r.b)) r.b *= 100; });
      atoms.forEach((a) => { if (Number.isFinite(a.b)) a.b *= 100; });
    }

    return { residues, atoms };
  }

  /* ══ §2 — ÁNGULOS DIEDROS Y RAMACHANDRAN ═════════════════════════════════ */

  function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }; }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) { return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }; }
  function norm(a) { return Math.sqrt(dot(a, a)); }
  function dist(a, b) { return norm(sub(a, b)); }

  function unit(a) {
    const n = norm(a);
    return n > 1e-12 ? { x: a.x / n, y: a.y / n, z: a.z / n } : { x: 0, y: 0, z: 0 };
  }

  /** Ángulo diedro en grados [-180, 180] definido por cuatro átomos. */
  function dihedral(p1, p2, p3, p4) {
    if (!p1 || !p2 || !p3 || !p4) return null;
    const b1 = sub(p2, p1);
    const b2 = sub(p3, p2);
    const b3 = sub(p4, p3);
    const b2u = unit(b2);
    const n1 = cross(b1, b2);
    const n2 = cross(b2, b3);
    if (norm(n1) < 1e-9 || norm(n2) < 1e-9) return null;
    const m1 = cross(b2u, n1);
    const x = dot(n1, n2);
    const y = dot(m1, n2);
    return (Math.atan2(y, x) * 180) / Math.PI;
  }

  function ramachandranRegion(phi, psi, aa) {
    if (!Number.isFinite(phi) || !Number.isFinite(psi)) return 'terminal';
    if (aa === 'G') return 'favored'; // la glicina carece de Cβ
    // Regiones favorecidas estándar (αR, β, PPII, αL)
    const alphaR = phi >= -160 && phi <= -35 && psi >= -75 && psi <= 30;
    const beta = phi >= -180 && phi <= -45 && (psi >= 85 || psi <= -140);
    const alphaL = phi >= 35 && phi <= 95 && psi >= -20 && psi <= 80;
    if (alphaR || beta || alphaL) return 'favored';
    // Regiones permitidas ampliadas
    const allowed = (phi >= -180 && phi <= -20 && psi >= -180 && psi <= 180)
      || (phi >= 20 && phi <= 120 && psi >= -60 && psi <= 110);
    return allowed ? 'allowed' : 'outlier';
  }

  function backboneGeometry(residues = []) {
    const perResidue = [];
    const outliers = [];
    const cisPeptides = [];
    const counts = { favored: 0, allowed: 0, outlier: 0 };

    residues.forEach((r, i) => {
      const prev = i > 0 && residues[i - 1].chain === r.chain ? residues[i - 1] : null;
      const next = i + 1 < residues.length && residues[i + 1].chain === r.chain ? residues[i + 1] : null;
      const prevConnected = prev && dist(prev.backbone.C || prev, r.backbone.N || r) < 2.0;
      const nextConnected = next && dist(r.backbone.C || r, next.backbone.N || next) < 2.0;

      const phi = prevConnected ? dihedral(prev.backbone.C, r.backbone.N, r.backbone.CA, r.backbone.C) : null;
      const psi = nextConnected ? dihedral(r.backbone.N, r.backbone.CA, r.backbone.C, next.backbone.N) : null;
      const omega = prevConnected ? dihedral(prev.backbone.CA, prev.backbone.C, r.backbone.N, r.backbone.CA) : null;

      const region = ramachandranRegion(phi, psi, r.aa);
      if (region !== 'terminal') counts[region] += 1;
      if (region === 'outlier') outliers.push({ chain: r.chain, resSeq: r.resSeq, aa: r.aa, phi, psi });
      if (Number.isFinite(omega) && Math.abs(omega) < 30) {
        cisPeptides.push({ chain: r.chain, from: prev.resSeq, to: r.resSeq, aa: r.aa, omega });
      }
      perResidue.push({ resSeq: r.resSeq, chain: r.chain, pdbChain: r.pdbChain, iCode: r.iCode, aa: r.aa, phi, psi, omega, region });
    });

    const evaluated = counts.favored + counts.allowed + counts.outlier || 1;
    return {
      perResidue,
      evaluated,
      favoredFraction: counts.favored / evaluated,
      allowedFraction: counts.allowed / evaluated,
      outlierFraction: counts.outlier / evaluated,
      outliers,
      cisPeptides,
    };
  }

  /* ══ §3 — DSSP REAL (Kabsch & Sander 1983) ═══════════════════════════════ */

  /**
   * Coloca el hidrógeno amida de i sobre la bisectriz C(i-1)–N(i)–CA(i), a 1.01 Å.
   * La prolina y el extremo N carecen de H amida.
   */
  function assignAmideHydrogens(residues = []) {
    residues.forEach((r, i) => {
      r.H = null;
      if (r.aa === 'P' || i === 0) return;
      const prev = residues[i - 1];
      if (!prev || prev.chain !== r.chain) return;
      const cPrev = prev.backbone.C;
      const n = r.backbone.N;
      const ca = r.backbone.CA;
      if (!cPrev || !n || !ca || dist(cPrev, n) > 2.0) return;
      const u1 = unit(sub(n, cPrev));
      const u2 = unit(sub(n, ca));
      const dir = unit({ x: u1.x + u2.x, y: u1.y + u2.y, z: u1.z + u2.z });
      r.H = { x: n.x + 1.01 * dir.x, y: n.y + 1.01 * dir.y, z: n.z + 1.01 * dir.z };
    });
  }

  /**
   * Energía electrostática DSSP (kcal/mol) entre C=O de donor y N-H de acceptor:
   * E = 0.084 * (1/rON + 1/rCH - 1/rOH - 1/rCN) * 332
   * Hay puente de hidrógeno cuando E < -0.5 kcal/mol.
   */
  function dsspEnergy(donorCO, acceptorNH) {
    const C = donorCO.backbone?.C;
    const O = donorCO.backbone?.O;
    const N = acceptorNH.backbone?.N;
    const H = acceptorNH.H;
    if (!C || !O || !N || !H) return 0;
    const rON = dist(O, N);
    const rCH = dist(C, H);
    const rOH = dist(O, H);
    const rCN = dist(C, N);
    if (rON < 0.5 || rCH < 0.5 || rOH < 0.5 || rCN < 0.5) return 0;
    if (rON > 5.2) return 0;
    return 0.084 * (1 / rON + 1 / rCH - 1 / rOH - 1 / rCN) * 332;
  }

  function dsspSecondaryStructure(residues = []) {
    const n = residues.length;
    const hasBackbone = residues.filter((r) => r.backbone.N && r.backbone.CA && r.backbone.C && r.backbone.O).length >= Math.max(4, n * 0.7);
    if (!hasBackbone && Core?.secondaryStructure) {
      return Core.secondaryStructure(residues);
    }

    assignAmideHydrogens(residues);
    const hbondSet = new Set();
    const hbonds = [];
    for (let i = 0; i < n; i += 1) {
      for (let j = 0; j < n; j += 1) {
        if (Math.abs(i - j) < 2 || residues[i].chain !== residues[j].chain) continue;
        const e = dsspEnergy(residues[i], residues[j]);
        if (e < -0.5) {
          hbondSet.add(`${i}->${j}`);
          hbonds.push({ donorCO: residues[i].resSeq, acceptorNH: residues[j].resSeq, i, j, energy: e });
        }
      }
    }
    const bonded = (i, j) => hbondSet.has(`${i}->${j}`);

    // n-turns (3, 4 y 5)
    const turn3 = new Array(n).fill(false);
    const turn4 = new Array(n).fill(false);
    const turn5 = new Array(n).fill(false);
    for (let i = 0; i < n; i += 1) {
      if (i + 3 < n && bonded(i, i + 3)) turn3[i] = true;
      if (i + 4 < n && bonded(i, i + 4)) turn4[i] = true;
      if (i + 5 < n && bonded(i, i + 5)) turn5[i] = true;
    }

    const code = new Array(n).fill('C');
    // Giro aislado
    for (let i = 0; i < n; i += 1) {
      if (turn3[i]) for (let k = i + 1; k <= i + 2 && k < n; k += 1) code[k] = 'T';
      if (turn4[i]) for (let k = i + 1; k <= i + 3 && k < n; k += 1) code[k] = 'T';
      if (turn5[i]) for (let k = i + 1; k <= i + 4 && k < n; k += 1) code[k] = 'T';
    }
    // 3_10 (G) y π (I)
    for (let i = 1; i + 3 < n; i += 1) {
      if (turn3[i - 1] && turn3[i]) for (let k = i; k <= i + 2; k += 1) code[k] = 'G';
    }
    for (let i = 1; i + 5 < n; i += 1) {
      if (turn5[i - 1] && turn5[i]) for (let k = i; k <= i + 4; k += 1) code[k] = 'I';
    }
    // Puentes β paralelos y antiparalelos (Kabsch & Sander)
    const bridge = new Array(n).fill(false);
    for (let i = 1; i + 1 < n; i += 1) {
      for (let j = i + 3; j + 1 < n; j += 1) {
        const parallel = (bonded(i - 1, j) && bonded(j, i + 1)) || (bonded(j - 1, i) && bonded(i, j + 1));
        const anti = (bonded(i, j) && bonded(j, i)) || (bonded(i - 1, j + 1) && bonded(j - 1, i + 1));
        if (parallel || anti) { bridge[i] = true; bridge[j] = true; }
      }
    }
    for (let i = 0; i < n; i += 1) {
      if (!bridge[i]) continue;
      code[i] = (bridge[i - 1] || bridge[i + 1]) ? 'E' : 'B';
    }
    // Hélice α (4-turns consecutivos) domina según jerarquía DSSP
    for (let i = 1; i + 4 < n; i += 1) {
      if (turn4[i - 1] && turn4[i]) for (let k = i; k <= i + 3; k += 1) code[k] = 'H';
    }

    // Colapsado a 3 estados (H/E/C) + detalle de 8 estados
    const three = code.map((c) => ((c === 'H' || c === 'G' || c === 'I') ? 'H' : (c === 'E' || c === 'B') ? 'E' : 'C'));
    const segments = [];
    let cur = null;
    three.forEach((c, i) => {
      if (c === 'C') { if (cur) { segments.push(cur); cur = null; } return; }
      if (cur && cur.type === c && residues[i].chain === cur.chain) { cur.end = residues[i].resSeq; cur.length += 1; return; }
      if (cur) segments.push(cur);
      cur = { type: c, dssp: code[i], chain: residues[i].chain, start: residues[i].resSeq, end: residues[i].resSeq, length: 1 };
    });
    if (cur) segments.push(cur);

    const hCount = three.filter((c) => c === 'H').length;
    const eCount = three.filter((c) => c === 'E').length;
    const turnCount = code.filter((c) => c === 'T').length;
    return {
      assignment: three.join(''),
      dssp8: code.join(''),
      helixFraction: n ? hCount / n : 0,
      sheetFraction: n ? eCount / n : 0,
      turnFraction: n ? turnCount / n : 0,
      coilFraction: n ? (n - hCount - eCount) / n : 1,
      helixCount: hCount,
      sheetCount: eCount,
      turnCount,
      hbondCount: hbonds.length,
      hbonds: hbonds.slice(0, 200),
      segments,
      method: 'DSSP (Kabsch & Sander 1983, puentes H de backbone)',
    };
  }

  /* ══ §4 — SUPERFICIE ACCESIBLE SASA (Shrake & Rupley 1973) ═══════════════ */

  function fibonacciSphere(samples = 64) {
    const pts = [];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < samples; i += 1) {
      const y = 1 - (i / Math.max(1, samples - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
    }
    return pts;
  }

  const SPHERE_POINTS = fibonacciSphere(60);

  function computeSasa(residues = [], atoms = []) {
    if (!atoms.length) return { total: 0, polar: 0, apolar: 0, buriedCount: 0, exposedCount: 0, perResidue: [] };
    // Rejilla espacial para que sea O(N) y no O(N²)
    const cell = 7.0;
    const grid = new Map();
    const keyOf = (ix, iy, iz) => `${ix}:${iy}:${iz}`;
    atoms.forEach((a, idx) => {
      a._effR = (a.radius || 1.7) + WATER_PROBE;
      const ix = Math.floor(a.x / cell);
      const iy = Math.floor(a.y / cell);
      const iz = Math.floor(a.z / cell);
      const k = keyOf(ix, iy, iz);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(idx);
    });

    const resArea = new Array(residues.length).fill(0);
    let polar = 0;
    let apolar = 0;

    atoms.forEach((a, idx) => {
      const rA = a._effR;
      const ix = Math.floor(a.x / cell);
      const iy = Math.floor(a.y / cell);
      const iz = Math.floor(a.z / cell);
      const neighbors = [];
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const bucket = grid.get(keyOf(ix + dx, iy + dy, iz + dz));
            if (!bucket) continue;
            for (let m = 0; m < bucket.length; m += 1) {
              const j = bucket[m];
              if (j === idx) continue;
              const b = atoms[j];
              const maxD = rA + b._effR;
              const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
              if (d2 < maxD * maxD) neighbors.push(b);
            }
          }
        }
      }

      let accessible = 0;
      for (let s = 0; s < SPHERE_POINTS.length; s += 1) {
        const sp = SPHERE_POINTS[s];
        const px = a.x + rA * sp.x;
        const py = a.y + rA * sp.y;
        const pz = a.z + rA * sp.z;
        let occluded = false;
        for (let k = 0; k < neighbors.length; k += 1) {
          const b = neighbors[k];
          const d2 = (px - b.x) ** 2 + (py - b.y) ** 2 + (pz - b.z) ** 2;
          if (d2 < b._effR * b._effR) { occluded = true; break; }
        }
        if (!occluded) accessible += 1;
      }

      const area = (accessible / SPHERE_POINTS.length) * 4 * Math.PI * rA * rA;
      resArea[a.resIndex] += area;
      if (a.elem === 'N' || a.elem === 'O') polar += area;
      else apolar += area;
    });

    let buriedCount = 0;
    let exposedCount = 0;
    const perResidue = residues.map((r, i) => {
      const sasa = resArea[i];
      const max = MAX_SASA[r.aa] || 200;
      const rsa = Math.min(1.5, sasa / max);
      const state = rsa < 0.20 ? 'buried' : rsa > 0.50 ? 'exposed' : 'partial';
      if (state === 'buried') buriedCount += 1;
      if (state === 'exposed') exposedCount += 1;
      return { resSeq: r.resSeq, chain: r.chain, pdbChain: r.pdbChain, iCode: r.iCode, aa: r.aa, sasa, rsa, state };
    });

    const total = polar + apolar;
    return {
      total,
      polar,
      apolar,
      polarFraction: total ? polar / total : 0,
      apolarFraction: total ? apolar / total : 0,
      buriedCount,
      exposedCount,
      buriedFraction: residues.length ? buriedCount / residues.length : 0,
      perResidue,
    };
  }

  /* ══ §5 — INTERACCIONES QUÍMICAS REALES ══════════════════════════════════ */

  /**
   * Puentes disulfuro existentes (Sγ–Sγ ≤ 2.3 Å) y pares de residuos donde
   * mutar a Cys podría crear un disulfuro estabilizante (Craig & Dombkowski
   * 2013: Cβ–Cβ entre 3.3 y 4.6 Å, Cα–Cα entre 4.2 y 6.6 Å, separación ≥ 8 aa).
   */
  function analyzeDisulfides(residues = []) {
    const formed = [];
    const unpaired = [];
    const pairedSet = new Set();
    const cys = residues.filter((r) => r.aa === 'C');

    for (let i = 0; i < cys.length; i += 1) {
      for (let j = i + 1; j < cys.length; j += 1) {
        const a = cys[i];
        const b = cys[j];
        const sgA = a.backbone.SG;
        const sgB = b.backbone.SG;
        const dSG = sgA && sgB ? dist(sgA, sgB) : null;
        const dCA = dist(a, b);
        if ((dSG != null && dSG <= 2.35) || (dSG == null && dCA <= 6.2)) {
          formed.push({
            chainA: a.chain, resA: a.resSeq,
            chainB: b.chain, resB: b.resSeq,
            distanceSG: dSG,
            distanceCA: dCA,
            chi3: sgA && sgB && a.backbone.CB && b.backbone.CB ? dihedral(a.backbone.CB, sgA, sgB, b.backbone.CB) : null,
          });
          pairedSet.add(`${a.chain}:${a.resSeq}`);
          pairedSet.add(`${b.chain}:${b.resSeq}`);
        }
      }
    }
    cys.forEach((r) => {
      if (!pairedSet.has(`${r.chain}:${r.resSeq}`)) unpaired.push({ chain: r.chain, resSeq: r.resSeq });
    });

    // Candidatos para ingeniería de disulfuros (termoestabilización)
    const candidates = [];
    for (let i = 0; i < residues.length; i += 1) {
      const a = residues[i];
      if (a.aa === 'P' || a.aa === 'C' || !a.backbone.CB) continue;
      for (let j = i + 8; j < residues.length; j += 1) {
        const b = residues[j];
        if (b.aa === 'P' || b.aa === 'C' || !b.backbone.CB) continue;
        const dCB = dist(a.backbone.CB, b.backbone.CB);
        if (dCB < 3.4 || dCB > 4.5) continue;
        const dCA = dist(a, b);
        if (dCA < 4.4 || dCA > 6.5) continue;
        const score = Math.max(0, 100 - Math.abs(dCB - 3.85) * 70 - Math.abs(dCA - 5.6) * 25);
        candidates.push({
          chainA: a.chain, resA: a.resSeq, aaA: a.aa,
          chainB: b.chain, resB: b.resSeq, aaB: b.aa,
          mutation: `${a.aa}${a.resSeq}C + ${b.aa}${b.resSeq}C`,
          distanceCB: dCB,
          distanceCA: dCA,
          separation: Math.abs(b.resSeq - a.resSeq),
          score: Math.round(score),
        });
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    return { formed, unpaired, candidates: candidates.slice(0, 12) };
  }

  /** Puentes salinos reales entre átomos cargados opuestos (≤ 4.0 Å). */
  function analyzeSaltBridges(residues = []) {
    const POS_ATOMS = { K: ['NZ'], R: ['NH1', 'NH2', 'NE'], H: ['ND1', 'NE2'] };
    const NEG_ATOMS = { D: ['OD1', 'OD2'], E: ['OE1', 'OE2'] };
    const pos = [];
    const neg = [];
    residues.forEach((r) => {
      if (POS_ATOMS[r.aa]) {
        const pts = r.atoms.filter((a) => POS_ATOMS[r.aa].includes(a.name));
        if (pts.length) pos.push({ r, pts });
      }
      if (NEG_ATOMS[r.aa]) {
        const pts = r.atoms.filter((a) => NEG_ATOMS[r.aa].includes(a.name));
        if (pts.length) neg.push({ r, pts });
      }
    });
    const bridges = [];
    pos.forEach((p) => {
      neg.forEach((n) => {
        if (p.r.chain === n.r.chain && Math.abs(p.r.resSeq - n.r.resSeq) < 2) return;
        let best = Infinity;
        let pair = null;
        p.pts.forEach((pa) => n.pts.forEach((na) => {
          const d = dist(pa, na);
          if (d < best) { best = d; pair = [pa.name, na.name]; }
        }));
        if (best <= 4.0) {
          bridges.push({
            posChain: p.r.chain, posRes: p.r.resSeq, posAA: p.r.aa, posAtom: pair[0],
            negChain: n.r.chain, negRes: n.r.resSeq, negAA: n.r.aa, negAtom: pair[1],
            distance: best,
          });
        }
      });
    });
    bridges.sort((a, b) => a.distance - b.distance);
    return bridges;
  }

  /** Choques estéricos entre átomos pesados de residuos no adyacentes. */
  function analyzeClashes(atoms = []) {
    const clashes = [];
    const cell = 4.0;
    const grid = new Map();
    const key = (ix, iy, iz) => `${ix}:${iy}:${iz}`;
    atoms.forEach((a, i) => {
      const k = key(Math.floor(a.x / cell), Math.floor(a.y / cell), Math.floor(a.z / cell));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(i);
    });
    for (let i = 0; i < atoms.length; i += 1) {
      const a = atoms[i];
      const ix = Math.floor(a.x / cell);
      const iy = Math.floor(a.y / cell);
      const iz = Math.floor(a.z / cell);
      for (let dx = -1; dx <= 1; dx += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            const bucket = grid.get(key(ix + dx, iy + dy, iz + dz));
            if (!bucket) continue;
            for (let m = 0; m < bucket.length; m += 1) {
              const j = bucket[m];
              if (j <= i) continue;
              const b = atoms[j];
              if (a.chain === b.chain && Math.abs(a.resSeq - b.resSeq) <= 1) continue;
              if (a.aa === 'C' && b.aa === 'C' && a.name === 'SG' && b.name === 'SG') continue;
              const d = dist(a, b);
              const overlap = (a.radius + b.radius) - d;
              if (overlap >= 0.45) {
                clashes.push({
                  resA: `${a.aa}${a.resSeq}`, atomA: a.name,
                  resB: `${b.aa}${b.resSeq}`, atomB: b.name,
                  distance: d, overlap,
                });
              }
            }
          }
        }
      }
    }
    clashes.sort((a, b) => b.overlap - a.overlap);
    const clashScore = atoms.length ? (clashes.length * 1000) / atoms.length : 0;
    return { count: clashes.length, clashScore, worst: clashes.slice(0, 15) };
  }

  /* ══ §6 — DETECCIÓN GEOMÉTRICA DE CAVIDADES (LIGSITE) ════════════════════ */

  /**
   * Busca cavidades/bolsillos con el criterio proteína–disolvente–proteína
   * de Hendlich et al. (1997): en una malla de 2.0 Å, un punto libre cuenta
   * como bolsillo si a lo largo de al menos 4 de las 7 direcciones (3 ejes +
   * 4 diagonales cúbicas) choca con átomos de la proteína por ambos lados.
   */
  function detectPockets(residues = [], atoms = []) {
    if (residues.length < 25 || !atoms.length) return [];
    const step = 2.0;
    const voxelVol = step * step * step;
    const xs = atoms.map((a) => a.x);
    const ys = atoms.map((a) => a.y);
    const zs = atoms.map((a) => a.z);
    const minX = Math.min(...xs) - 2;
    const minY = Math.min(...ys) - 2;
    const minZ = Math.min(...zs) - 2;
    const nx = Math.min(48, Math.ceil((Math.max(...xs) + 2 - minX) / step));
    const ny = Math.min(48, Math.ceil((Math.max(...ys) + 2 - minY) / step));
    const nz = Math.min(48, Math.ceil((Math.max(...zs) + 2 - minZ) / step));
    const idx = (i, j, k) => (i * ny + j) * nz + k;
    const occ = new Uint8Array(nx * ny * nz);

    // Marca los vóxeles ocupados por átomos (radio vdw + sonda)
    atoms.forEach((a) => {
      const r = (a.radius || 1.7) + 1.1;
      const r2 = r * r;
      const i0 = Math.max(0, Math.floor((a.x - r - minX) / step));
      const i1 = Math.min(nx - 1, Math.ceil((a.x + r - minX) / step));
      const j0 = Math.max(0, Math.floor((a.y - r - minY) / step));
      const j1 = Math.min(ny - 1, Math.ceil((a.y + r - minY) / step));
      const k0 = Math.max(0, Math.floor((a.z - r - minZ) / step));
      const k1 = Math.min(nz - 1, Math.ceil((a.z + r - minZ) / step));
      for (let i = i0; i <= i1; i += 1) {
        const px = minX + i * step;
        for (let j = j0; j <= j1; j += 1) {
          const py = minY + j * step;
          for (let k = k0; k <= k1; k += 1) {
            const pz = minZ + k * step;
            if ((px - a.x) ** 2 + (py - a.y) ** 2 + (pz - a.z) ** 2 <= r2) occ[idx(i, j, k)] = 1;
          }
        }
      }
    });

    const dirs = [
      [1, 0, 0], [0, 1, 0], [0, 0, 1],
      [1, 1, 1], [1, 1, -1], [1, -1, 1], [-1, 1, 1],
    ];
    const psp = new Uint8Array(nx * ny * nz);
    const maxRay = 7; // hasta 14 Å por lado
    for (let i = 1; i < nx - 1; i += 1) {
      for (let j = 1; j < ny - 1; j += 1) {
        for (let k = 1; k < nz - 1; k += 1) {
          const p = idx(i, j, k);
          if (occ[p]) continue;
          let events = 0;
          for (let d = 0; d < dirs.length; d += 1) {
            const [di, dj, dk] = dirs[d];
            let hitPos = false;
            let hitNeg = false;
            for (let s = 1; s <= maxRay; s += 1) {
              const ii = i + di * s; const jj = j + dj * s; const kk = k + dk * s;
              if (ii < 0 || ii >= nx || jj < 0 || jj >= ny || kk < 0 || kk >= nz) break;
              if (occ[idx(ii, jj, kk)]) { hitPos = true; break; }
            }
            if (!hitPos) continue;
            for (let s = 1; s <= maxRay; s += 1) {
              const ii = i - di * s; const jj = j - dj * s; const kk = k - dk * s;
              if (ii < 0 || ii >= nx || jj < 0 || jj >= ny || kk < 0 || kk >= nz) break;
              if (occ[idx(ii, jj, kk)]) { hitNeg = true; break; }
            }
            if (hitPos && hitNeg) events += 1;
          }
          if (events >= 5) psp[p] = events;
        }
      }
    }

    // Agrupa vóxeles contiguos por búsqueda en anchura
    const visited = new Uint8Array(nx * ny * nz);
    const pockets = [];
    for (let i = 1; i < nx - 1; i += 1) {
      for (let j = 1; j < ny - 1; j += 1) {
        for (let k = 1; k < nz - 1; k += 1) {
          const start = idx(i, j, k);
          if (!psp[start] || visited[start]) continue;
          const queue = [[i, j, k]];
          visited[start] = 1;
          const voxels = [];
          while (queue.length) {
            const [ci, cj, ck] = queue.pop();
            voxels.push([minX + ci * step, minY + cj * step, minZ + ck * step, psp[idx(ci, cj, ck)]]);
            for (let di = -1; di <= 1; di += 1) {
              for (let dj = -1; dj <= 1; dj += 1) {
                for (let dk = -1; dk <= 1; dk += 1) {
                  if (!di && !dj && !dk) continue;
                  const ni = ci + di; const nj = cj + dj; const nk = ck + dk;
                  if (ni < 0 || ni >= nx || nj < 0 || nj >= ny || nk < 0 || nk >= nz) continue;
                  const np = idx(ni, nj, nk);
                  if (!visited[np] && psp[np]) { visited[np] = 1; queue.push([ni, nj, nk]); }
                }
              }
            }
          }
          if (voxels.length < 4) continue; // descarta huecos < 32 Å³
          const cx = voxels.reduce((s, v) => s + v[0], 0) / voxels.length;
          const cy = voxels.reduce((s, v) => s + v[1], 0) / voxels.length;
          const cz = voxels.reduce((s, v) => s + v[2], 0) / voxels.length;
          const lining = new Map();
          voxels.forEach(([vx, vy, vz]) => {
            residues.forEach((r) => {
              const d = Math.sqrt((r.x - vx) ** 2 + (r.y - vy) ** 2 + (r.z - vz) ** 2);
              if (d <= 6.0 && !lining.has(r.resSeq)) lining.set(r.resSeq, r);
            });
          });
          const liningList = [...lining.values()];
          if (liningList.length < 4) continue;
          const hydro = liningList.reduce((s, r) => s + ((Core?.HYDROPATHY?.[r.aa]) || 0), 0) / liningList.length;
          const plddts = liningList.map((r) => r.b).filter(Number.isFinite);
          const meanPlddt = plddts.length ? plddts.reduce((a, b) => a + b, 0) / plddts.length : null;
          pockets.push({
            volume: voxels.length * voxelVol,
            center: { x: cx, y: cy, z: cz },
            enclosure: voxels.reduce((s, v) => s + v[3], 0) / (voxels.length * 7),
            hydropathy: hydro,
            meanPlddt,
            liningCount: liningList.length,
            liningResidues: liningList.slice(0, 24).map((r) => ({ chain: r.chain, resSeq: r.resSeq, aa: r.aa })),
          });
        }
      }
    }
    pockets.sort((a, b) => b.volume - a.volume);
    return pockets.slice(0, 6).map((p, i) => ({ id: `P${i + 1}`, rank: i + 1, ...p }));
  }

  /* ══ §7 — DOMINIOS, SITIOS DE CORTE Y PARCHES DE SUPERFICIE ══════════════ */

  /**
   * Segmentación en dominios compactos por mínima densidad de contactos
   * cruzados (índice de aislamiento tipo DomainParser/PDP).
   */
  function detectDomains(residues = [], contacts = []) {
    const n = residues.length;
    if (n < 90) {
      return [{ id: 'D1', start: residues[0]?.resSeq || 1, end: residues[n - 1]?.resSeq || n, length: n, compact: true }];
    }
    const minDom = 40;
    const cuts = [];
    for (let k = minDom; k < n - minDom; k += 1) {
      let cross = 0;
      let left = 0;
      let right = 0;
      contacts.forEach((c) => {
        if (c.i < k && c.j >= k) cross += 1;
        else if (c.j < k) left += 1;
        else right += 1;
      });
      const expected = Math.sqrt(Math.max(1, left) * Math.max(1, right));
      const ratio = cross / expected;
      cuts.push({ index: k, resSeq: residues[k].resSeq, cross, ratio });
    }
    cuts.sort((a, b) => a.ratio - b.ratio);
    const chosen = [];
    cuts.forEach((c) => {
      if (c.ratio > 0.22) return;
      if (chosen.every((x) => Math.abs(x.index - c.index) >= minDom)) chosen.push(c);
    });
    chosen.sort((a, b) => a.index - b.index);
    const bounds = [0, ...chosen.slice(0, 3).map((c) => c.index), n];
    return bounds.slice(0, -1).map((b0, i) => {
      const b1 = bounds[i + 1] - 1;
      return {
        id: `D${i + 1}`,
        start: residues[b0].resSeq,
        end: residues[b1].resSeq,
        length: b1 - b0 + 1,
        hingeAfter: i < chosen.length ? chosen[i].resSeq : null,
      };
    });
  }

  /**
   * Puntos seguros para insertar un tag, partir la proteína (split-protein) o
   * truncar extremos: expuestos (RSA > 0.35), en loop (C) y lejos de contactos
   * de largo alcance.
   */
  function engineeringSites(residues = [], ss = {}, sasa = {}) {
    const n = residues.length;
    if (!n) return { nTermTrim: null, cTermTrim: null, splitSites: [], surfacePatches: [] };
    const assign = ss.assignment || '';
    const rsa = (i) => sasa.perResidue?.[i]?.rsa ?? 0.5;

    // Extremos desordenados recomendados para truncar si molestan al cristalizar/expresar
    let nTrim = 0;
    while (nTrim < Math.min(35, n) && assign[nTrim] === 'C' && ((residues[nTrim].b ?? 90) < 68 || rsa(nTrim) > 0.55)) nTrim += 1;
    let cTrim = 0;
    while (cTrim < Math.min(35, n) && assign[n - 1 - cTrim] === 'C' && ((residues[n - 1 - cTrim].b ?? 90) < 68 || rsa(n - 1 - cTrim) > 0.55)) cTrim += 1;

    // Loops internos expuestos aptos para inserción / split
    const splitSites = [];
    for (let i = 15; i < n - 15; i += 1) {
      if (assign.slice(i - 1, i + 2) !== 'CCC') continue;
      const r = rsa(i);
      if (r < 0.42) continue;
      splitSites.push({
        resSeq: residues[i].resSeq,
        aa: residues[i].aa,
        rsa: r,
        plddt: residues[i].b,
        score: Math.round(r * 70 + (100 - (residues[i].b ?? 75)) * 0.3),
      });
    }
    splitSites.sort((a, b) => b.score - a.score);
    const dedupSplits = [];
    splitSites.forEach((s) => {
      if (dedupSplits.every((d) => Math.abs(d.resSeq - s.resSeq) >= 8)) dedupSplits.push(s);
    });

    // Parches hidrofóbicos expuestos en superficie (riesgo de agregación)
    const hydro = Core?.HYDROPATHY || {};
    const exposedHydro = residues.filter((r, i) => rsa(i) >= 0.32 && (hydro[r.aa] || 0) >= 1.8);
    const visited = new Set();
    const patches = [];
    exposedHydro.forEach((seed) => {
      if (visited.has(seed.resSeq)) return;
      const cluster = [seed];
      visited.add(seed.resSeq);
      exposedHydro.forEach((other) => {
        if (!visited.has(other.resSeq) && dist(seed, other) <= 8.5) {
          visited.add(other.resSeq);
          cluster.push(other);
        }
      });
      if (cluster.length >= 3) {
        const area = cluster.reduce((s, r) => s + (sasa.perResidue?.[r.index]?.sasa || 0), 0);
        patches.push({
          size: cluster.length,
          area,
          residues: cluster.map((r) => `${r.aa}${r.resSeq}`),
          start: Math.min(...cluster.map((r) => r.resSeq)),
          end: Math.max(...cluster.map((r) => r.resSeq)),
        });
      }
    });
    patches.sort((a, b) => b.area - a.area);

    return {
      nTermTrim: nTrim >= 5 ? { from: residues[0].resSeq, to: residues[nTrim - 1].resSeq, length: nTrim } : null,
      cTermTrim: cTrim >= 5 ? { from: residues[n - cTrim].resSeq, to: residues[n - 1].resSeq, length: cTrim } : null,
      splitSites: dedupSplits.slice(0, 6),
      surfacePatches: patches.slice(0, 5),
    };
  }

  /* ══ §8 — SUPERPOSICIÓN 3D (KABSCH + TM-SCORE) ═══════════════════════════ */

  /** Diagonalización exacta 3×3 simétrica por rotaciones de Jacobi. */
  function jacobiEigen3(M) {
    const A = M.map((r) => r.slice());
    const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const pairs = [[0, 1], [0, 2], [1, 2]];
    for (let iter = 0; iter < 35; iter += 1) {
      let [p, q] = [0, 1];
      let max = Math.abs(A[0][1]);
      pairs.forEach(([i, j]) => { if (Math.abs(A[i][j]) > max) { max = Math.abs(A[i][j]); p = i; q = j; } });
      if (max < 1e-12) break;
      const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(1 + theta * theta));
      const c = 1 / Math.sqrt(1 + t * t);
      const s = t * c;
      const app = A[p][p] - t * A[p][q];
      const aqq = A[q][q] + t * A[p][q];
      A[p][p] = app; A[q][q] = aqq; A[p][q] = 0; A[q][p] = 0;
      for (let r = 0; r < 3; r += 1) {
        if (r === p || r === q) continue;
        const arp = c * A[r][p] - s * A[r][q];
        const arq = s * A[r][p] + c * A[r][q];
        A[r][p] = arp; A[p][r] = arp;
        A[r][q] = arq; A[q][r] = arq;
      }
      for (let r = 0; r < 3; r += 1) {
        const vrp = c * V[r][p] - s * V[r][q];
        const vrq = s * V[r][p] + c * V[r][q];
        V[r][p] = vrp; V[r][q] = vrq;
      }
    }
    const order = [0, 1, 2].sort((i, j) => A[j][j] - A[i][i]);
    return {
      values: order.map((i) => Math.max(0, A[i][i])),
      vectors: [0, 1, 2].map((row) => order.map((col) => V[row][col])),
    };
  }

  function matMul3(A, B) {
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) for (let k = 0; k < 3; k += 1) C[i][j] += A[i][k] * B[k][j];
    return C;
  }

  function matT3(A) { return [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[j][i])); }

  function det3(A) {
    return A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1])
      - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
      + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
  }

  /** Alineamiento global de secuencia (Needleman-Wunsch) para emparejar Cα. */
  function alignResidues(resA, resB) {
    const n = resA.length;
    const m = resB.length;
    if (n === m && resA.every((r, i) => r.aa === resB[i].aa)) {
      return resA.map((a, i) => [a, resB[i]]);
    }
    // Si son demasiado largas para DP cuadrática, empareja por numeración o posición
    if (n * m > 360000) {
      const bySeq = new Map(resB.map((r) => [r.resSeq, r]));
      const pairs = resA.map((a) => [a, bySeq.get(a.resSeq)]).filter((p) => p[1]);
      if (pairs.length >= Math.min(n, m) * 0.5) return pairs;
      const len = Math.min(n, m);
      return Array.from({ length: len }, (_, i) => [resA[i], resB[i]]);
    }
    const dp = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
    const ptr = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
    const gap = -2;
    for (let i = 1; i <= n; i += 1) { dp[i][0] = i * gap; ptr[i][0] = 1; }
    for (let j = 1; j <= m; j += 1) { dp[0][j] = j * gap; ptr[0][j] = 2; }
    for (let i = 1; i <= n; i += 1) {
      for (let j = 1; j <= m; j += 1) {
        const s = resA[i - 1].aa === resB[j - 1].aa ? 3 : -1;
        const diag = dp[i - 1][j - 1] + s;
        const up = dp[i - 1][j] + gap;
        const left = dp[i][j - 1] + gap;
        if (diag >= up && diag >= left) { dp[i][j] = diag; ptr[i][j] = 0; }
        else if (up >= left) { dp[i][j] = up; ptr[i][j] = 1; }
        else { dp[i][j] = left; ptr[i][j] = 2; }
      }
    }
    const pairs = [];
    let i = n; let j = m;
    while (i > 0 && j > 0) {
      const p = ptr[i][j];
      if (p === 0) { pairs.push([resA[i - 1], resB[j - 1]]); i -= 1; j -= 1; }
      else if (p === 1) i -= 1;
      else j -= 1;
    }
    return pairs.reverse();
  }

  /**
   * Superpone dos estructuras PDB reales con la rotación óptima de Kabsch.
   * Devuelve RMSD (Å), TM-score (Zhang & Skolnick 2004), GDT-TS y las
   * desviaciones por residuo.
   */
  function superposeStructures(pdbTextA = '', pdbTextB = '', { byPosition = false } = {}) {
    const parsedA = Core ? Core.parsePdb(pdbTextA) : parseAtoms(pdbTextA);
    const parsedB = Core ? Core.parsePdb(pdbTextB) : parseAtoms(pdbTextB);
    const resA = parsedA.residues || [];
    const resB = parsedB.residues || [];
    const pairs = byPosition && resA.length === resB.length
      ? resA.map((residue, index) => [residue, resB[index]]) : alignResidues(resA, resB);
    const N = pairs.length;
    if (N < 3) return { ok: false, error: 'Se necesitan al menos 3 residuos emparejados para superponer.' };

    const cA = [0, 0, 0];
    const cB = [0, 0, 0];
    pairs.forEach(([a, b]) => {
      cA[0] += a.x; cA[1] += a.y; cA[2] += a.z;
      cB[0] += b.x; cB[1] += b.y; cB[2] += b.z;
    });
    for (let k = 0; k < 3; k += 1) { cA[k] /= N; cB[k] /= N; }

    // Matriz de covarianza H = P^T Q (centrada)
    const H = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    pairs.forEach(([a, b]) => {
      const pa = [a.x - cA[0], a.y - cA[1], a.z - cA[2]];
      const qb = [b.x - cB[0], b.y - cB[1], b.z - cB[2]];
      for (let i = 0; i < 3; i += 1) for (let j = 0; j < 3; j += 1) H[i][j] += pa[i] * qb[j];
    });

    // SVD de H vía autovectores de H^T H
    const HtH = matMul3(matT3(H), H);
    const eig = jacobiEigen3(HtH);
    const V = eig.vectors;
    const HV = matMul3(H, V);
    const U = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let col = 0; col < 3; col += 1) {
      const colVec = { x: HV[0][col], y: HV[1][col], z: HV[2][col] };
      const u = unit(colVec);
      U[0][col] = u.x; U[1][col] = u.y; U[2][col] = u.z;
    }
    // Garantiza base ortonormal en la tercera columna y rotación propia (det = +1)
    const u0 = { x: U[0][0], y: U[1][0], z: U[2][0] };
    const u1 = { x: U[0][1], y: U[1][1], z: U[2][1] };
    const u2 = cross(u0, u1);
    U[0][2] = u2.x; U[1][2] = u2.y; U[2][2] = u2.z;

    let R = matMul3(V, matT3(U));
    if (det3(R) < 0) {
      const Vfix = V.map((row) => [row[0], row[1], -row[2]]);
      R = matMul3(Vfix, matT3(U));
    }

    const Ltarget = Math.max(resA.length, resB.length);
    const d0 = Ltarget > 15 ? Math.max(0.5, 1.24 * Math.cbrt(Ltarget - 15) - 1.8) : 0.5;
    let sumSq = 0;
    let tmSum = 0;
    let identical = 0;
    const cutCounts = { c1: 0, c2: 0, c4: 0, c8: 0 };
    const perResidue = pairs.map(([a, b]) => {
      const pa = [a.x - cA[0], a.y - cA[1], a.z - cA[2]];
      const rot = [
        R[0][0] * pa[0] + R[0][1] * pa[1] + R[0][2] * pa[2] + cB[0],
        R[1][0] * pa[0] + R[1][1] * pa[1] + R[1][2] * pa[2] + cB[1],
        R[2][0] * pa[0] + R[2][1] * pa[1] + R[2][2] * pa[2] + cB[2],
      ];
      const d = Math.sqrt((rot[0] - b.x) ** 2 + (rot[1] - b.y) ** 2 + (rot[2] - b.z) ** 2);
      sumSq += d * d;
      tmSum += 1 / (1 + (d / d0) ** 2);
      if (a.aa === b.aa) identical += 1;
      if (d <= 1) cutCounts.c1 += 1;
      if (d <= 2) cutCounts.c2 += 1;
      if (d <= 4) cutCounts.c4 += 1;
      if (d <= 8) cutCounts.c8 += 1;
      return { resA: a.resSeq, aaA: a.aa, chainA: a.pdbChain, iCodeA: a.iCode,
        resB: b.resSeq, aaB: b.aa, chainB: b.pdbChain, iCodeB: b.iCode, distance: d };
    });

    const rmsd = Math.sqrt(sumSq / N);
    const tmScore = tmSum / Ltarget;
    const gdtTs = ((cutCounts.c1 + cutCounts.c2 + cutCounts.c4 + cutCounts.c8) / (4 * N)) * 100;
    return {
      ok: true,
      alignedLength: N,
      lengthA: resA.length,
      lengthB: resB.length,
      sequenceIdentity: identical / N,
      rmsd,
      tmScore,
      gdtTs,
      sameFold: tmScore >= 0.5,
      rotation: R,
      centroidA: cA,
      centroidB: cB,
      perResidue,
    };
  }

  /** Ejecuta todo el análisis estructural profundo sobre un texto PDB real. */
  function analyzeDeepStructure(pdbText = '', contacts = [], { usePlddt = true } = {}) {
    const { residues, atoms } = parseAtoms(pdbText);
    if (!residues.length) return null;
    if (!usePlddt) residues.forEach((residue) => { residue.b = null; });
    const ramachandran = backboneGeometry(residues);
    const dssp = dsspSecondaryStructure(residues);
    const sasa = computeSasa(residues, atoms);
    const disulfides = analyzeDisulfides(residues);
    const saltBridges = analyzeSaltBridges(residues);
    const clashes = analyzeClashes(atoms);
    const pockets = detectPockets(residues, atoms);
    const domains = detectDomains(residues, contacts);
    const engineering = engineeringSites(residues, dssp, sasa);
    return {
      atomCount: atoms.length,
      residueCount: residues.length,
      ramachandran,
      dssp,
      sasa,
      disulfides,
      saltBridges,
      clashes,
      pockets,
      domains,
      engineering,
    };
  }

  global.SynBioFoldStudioStructure = {
    VDW_RADIUS,
    MAX_SASA,
    parseAtoms,
    dihedral,
    backboneGeometry,
    dsspSecondaryStructure,
    computeSasa,
    analyzeDisulfides,
    analyzeSaltBridges,
    analyzeClashes,
    detectPockets,
    detectDomains,
    engineeringSites,
    superposeStructures,
    analyzeDeepStructure,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.SynBioFoldStudioStructure;
  }
})(typeof window !== 'undefined' ? window : globalThis);
