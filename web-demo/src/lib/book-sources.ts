/** Texts already stored under examples/. The guide loads these strings; it does not fetch them. */

export const REPRESSILATOR_RING = `// Elowitz & Leibler (2000) repressilator: a three-repressor ring.
// lambda PR (pLambda) drives lacI, pLac drives tetR, pTet drives cI.
// LacI represses pLac, TetR represses pTet, and cI represses pLambda.
// The ~> lines are repression, not DNA order.

circuit Repressilator {
    pLambda -> B0034 -> LacI -> B0015
    pLac -> B0034 -> TetR -> B0015
    pTet -> B0034 -> cI -> B0015
    LacI ~> pLac
    TetR ~> pTet
    cI ~> pLambda
}
`;

export const EGFP_GUIDE = `circuit EgfpGuide {
    host: "E_coli"
    promoter: pLac
    rbs: B0034
    gene: GFP
    terminator: B0015
    sequence target = "ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTGGTGCCCATCCTGGTCGAGCTGGACGGCGACGTAAACGGCCACAAGTTCAGCGTGTCCGGCGAGGGCGAGGGCGATGCCACC"
}
`;

export const EGFP_GUIDE_CCDB = `circuit EgfpGuideCcdB {
    host: "E_coli"
    promoter: pLac
    rbs: B0034
    gene: GFP
    terminator: B0015
    product: "CcdB"
    sequence target = "ATGGTGAGCAAGGGCGAGGAGCTGTTCACCGGGGTGGTGCCCATCCTGGTCGAGCTGGACGGCGACGTAAACGGCCACAAGTTCAGCGTGTCCGGCGAGGGCGAGGGCGATGCCACC"
}
`;

export const BUNDLED_SOURCES: Record<string, { name: string; text: string }> = {
  'repressilator-ring': { name: 'repressilator-ring.bio', text: REPRESSILATOR_RING },
  'egfp-guide': { name: 'egfp-guide.bio', text: EGFP_GUIDE },
  'egfp-guide-ccdb': { name: 'egfp-guide-ccdb.bio', text: EGFP_GUIDE_CCDB },
};
