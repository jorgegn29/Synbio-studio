'use strict';
importScripts('fold-studio-core.js', 'fold-studio-structure.js', 'fold-studio-lab-core.js');
self.onmessage = ({ data }) => {
  try {
    if (data.action === 'analyze') self.postMessage({ result: self.FoldStudioLabCore.analyze(data.pdb, data.cutoff) });
    else {
      const L = self.FoldStudioLabCore;
      const a = L.extract(data.pdb, data.chainA); const b = L.extract(data.reference, data.chainB);
      const pa = self.SynBioFoldStudioCore.parsePdb(a, { plddt: false }); const pb = self.SynBioFoldStudioCore.parsePdb(b, { plddt: false });
      if (Math.max(pa.residueCount, pb.residueCount) > 1200) throw new Error('La comparación local admite 1.200 residuos por cadena.');
      const result = self.SynBioFoldStudioStructure.superposeStructures(a, b);
      self.postMessage({ comparison: result, reference: b });
    }
  } catch (error) { self.postMessage({ error: error.message }); }
};
