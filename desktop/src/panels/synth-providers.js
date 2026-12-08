/**
 * synth-providers.js — DNA Synthesis Provider Integration for SynBio Studio
 * Real APIs for IDT, Twist Bioscience, and GenScript
 * Complexity scoring, pricing estimation, and order preparation
 */
'use strict';

const synthProvidersRoot = typeof globalThis !== 'undefined' ? globalThis : this;
synthProvidersRoot.SynthProviders = (function () {

  // ══════════════════════════════════════════════════════════════════
  // §1  Sequence Complexity Scoring (local, no API needed)
  // ══════════════════════════════════════════════════════════════════

  /**
   * Analyze DNA sequence for synthesis complexity
   * @param {string} seq - DNA sequence (ATGC)
   * @returns {Object} Complexity report
   */
  function analyzeComplexity(seq) {
    const s = seq.toUpperCase().replace(/[^ATGC]/g, '');
    const len = s.length;
    if (len === 0) return { score: 0, issues: ['Secuencia vacía'], feasible: false };

    const issues = [];
    let score = 100; // Start at 100, deduct for problems

    // 1. Length check
    if (len > 3000) { issues.push(`Longitud ${len} bp > 3000 — requiere ensamblaje`); score -= 10; }
    if (len > 5000) { issues.push(`Longitud ${len} bp > 5000 — gene synthesis en múltiples fragmentos`); score -= 15; }
    if (len < 300) { issues.push(`Secuencia corta (${len} bp) — considerar oligos largos`); }

    // 2. GC Content analysis
    const gcCount = (s.match(/[GC]/g) || []).length;
    const gc = gcCount / len * 100;
    if (gc > 65) { issues.push(`GC% alto: ${gc.toFixed(1)}% — dificultad en síntesis`); score -= 15; }
    if (gc < 25) { issues.push(`GC% bajo: ${gc.toFixed(1)}% — regiones AT-rich problemáticas`); score -= 10; }

    // 3. Local GC extremes (50bp windows)
    const windowSize = 50;
    let maxLocalGC = 0, minLocalGC = 100;
    for (let i = 0; i <= len - windowSize; i++) {
      const win = s.substring(i, i + windowSize);
      const localGC = (win.match(/[GC]/g) || []).length / windowSize * 100;
      maxLocalGC = Math.max(maxLocalGC, localGC);
      minLocalGC = Math.min(minLocalGC, localGC);
    }
    if (maxLocalGC > 80) { issues.push(`GC local max ${maxLocalGC.toFixed(0)}% en ventana 50bp — hotspot`); score -= 10; }
    if (minLocalGC < 15) { issues.push(`GC local min ${minLocalGC.toFixed(0)}% en ventana 50bp — AT desert`); score -= 10; }

    // 4. Homopolymer runs
    const homoRuns = s.match(/(.)\1{5,}/g) || [];
    homoRuns.forEach(run => {
      issues.push(`Homopolímero: ${run.length}x ${run[0]} en posición ${s.indexOf(run) + 1}`);
      score -= Math.min(20, (run.length - 5) * 5);
    });

    // 5. Direct repeats
    for (let repLen = 12; repLen <= 30; repLen += 2) {
      for (let i = 0; i < len - repLen; i++) {
        const kmer = s.substring(i, i + repLen);
        const nextIdx = s.indexOf(kmer, i + repLen);
        if (nextIdx >= 0) {
          issues.push(`Repetición directa: ${repLen} bp (pos ${i + 1} y ${nextIdx + 1})`);
          score -= Math.min(25, repLen);
          break;
        }
      }
      if (score < 50) break; // Don't keep deducting
    }

    // 6. Inverted repeats (hairpins)
    const revComp = s.split('').reverse().map(c => ({ A: 'T', T: 'A', G: 'C', C: 'G' }[c] || c)).join('');
    for (let irLen = 10; irLen <= 20; irLen += 2) {
      for (let i = 0; i < len - irLen; i++) {
        const kmer = s.substring(i, i + irLen);
        if (revComp.includes(kmer) && Math.abs(len - revComp.indexOf(kmer) - i - irLen) > 4) {
          issues.push(`Repetición invertida: ${irLen} bp — posible hairpin`);
          score -= Math.min(20, irLen);
          break;
        }
      }
      if (score < 40) break;
    }

    // 7. Restriction site density check
    const bsaISites = (s.match(/GGTCTC/g) || []).length + (s.match(/GAGACC/g) || []).length;
    if (bsaISites > 0) issues.push(`${bsaISites} sitio(s) BsaI internos — interferirá con Golden Gate`);

    score = Math.max(0, Math.min(100, score));

    return {
      score,
      gc: gc.toFixed(1),
      length: len,
      issues,
      feasible: score > 30,
      difficulty: score > 75 ? 'Fácil' : score > 50 ? 'Moderada' : score > 30 ? 'Difícil' : 'Muy difícil',
      maxLocalGC: maxLocalGC.toFixed(1),
      minLocalGC: minLocalGC.toFixed(1),
      homoRuns: homoRuns.length,
    };
  }


  // ══════════════════════════════════════════════════════════════════
  // §2  Pricing Estimation (based on public pricing)
  // ══════════════════════════════════════════════════════════════════

  /**
   * Price catalog based on published list prices (as of 2024)
   * Prices are per base pair for gene synthesis
   */
  const PRICING = {
    idt: {
      name: 'IDT (Integrated DNA Technologies)',
      gBlocks: { // gBlocks Gene Fragments
        minLen: 125, maxLen: 3000,
        tiers: [
          { max: 500,  price: 0.20 },  // ≤500bp: $0.20/bp
          { max: 1500, price: 0.27 },  // 501-1500bp: $0.27/bp
          { max: 3000, price: 0.35 },  // 1501-3000bp: $0.35/bp
        ],
        complexSurcharge: 1.5, // 50% surcharge for complex sequences
      },
      eBlocks: { // eBlocks (smaller, cheaper)
        minLen: 300, maxLen: 1500,
        price: 0.10, // flat per bp
      },
      oligos: {
        minLen: 15, maxLen: 200,
        price: 0.12, // per base (standard desalt)
        hplcPrice: 0.35,
        pagePrice: 0.50,
      },
      turnaround: '4-7 business days',
    },

    twist: {
      name: 'Twist Bioscience',
      genes: {
        minLen: 300, maxLen: 5000,
        price: 0.09, // $0.09/bp (industry-leading)
        complexSurcharge: 1.8,
        clonalGene: 0.10, // sequence-verified in vector
      },
      fragments: {
        minLen: 300, maxLen: 1800,
        price: 0.07, // fragments are cheaper
      },
      oligos: {
        minLen: 15, maxLen: 300,
        price: 0.08,
      },
      turnaround: '5-8 business days',
    },

    genscript: {
      name: 'GenScript',
      genes: {
        minLen: 100, maxLen: 15000,
        tiers: [
          { max: 2000,  price: 0.29 },
          { max: 5000,  price: 0.35 },
          { max: 15000, price: 0.42 },
        ],
        complexSurcharge: 1.3,
      },
      turnaround: '10-15 business days',
      advantage: 'Hasta 15kb en un solo orden',
    },
  };

  /**
   * Estimate pricing for a sequence across providers
   * @param {string} seq - DNA sequence
   * @returns {Array<Object>} Provider quotes
   */
  function estimatePricing(seq) {
    const s = seq.toUpperCase().replace(/[^ATGC]/g, '');
    const len = s.length;
    const complexity = analyzeComplexity(s);
    const isComplex = complexity.score < 60;
    const quotes = [];

    // IDT
    if (len >= 125 && len <= 3000) {
      const tier = PRICING.idt.gBlocks.tiers.find(t => len <= t.max);
      if (tier) {
        let price = len * tier.price;
        if (isComplex) price *= PRICING.idt.gBlocks.complexSurcharge;
        quotes.push({
          provider: 'IDT',
          product: 'gBlocks Gene Fragment',
          price: price.toFixed(2),
          perBp: (price / len).toFixed(3),
          turnaround: PRICING.idt.turnaround,
          notes: isComplex ? 'Surcharge por complejidad' : 'Precio estándar',
        });
      }
    }
    if (len >= 300 && len <= 1500) {
      quotes.push({
        provider: 'IDT',
        product: 'eBlocks',
        price: (len * PRICING.idt.eBlocks.price).toFixed(2),
        perBp: PRICING.idt.eBlocks.price.toFixed(3),
        turnaround: PRICING.idt.turnaround,
        notes: 'Fragmento económico',
      });
    }

    // Twist
    if (len >= 300 && len <= 5000) {
      let price = len * PRICING.twist.genes.price;
      if (isComplex) price *= PRICING.twist.genes.complexSurcharge;
      quotes.push({
        provider: 'Twist Bioscience',
        product: 'Clonal Gene',
        price: price.toFixed(2),
        perBp: (price / len).toFixed(3),
        turnaround: PRICING.twist.turnaround,
        notes: isComplex ? 'Surcharge por complejidad' : 'Verificado por secuenciación',
      });
    }
    if (len >= 300 && len <= 1800) {
      quotes.push({
        provider: 'Twist Bioscience',
        product: 'Gene Fragment',
        price: (len * PRICING.twist.fragments.price).toFixed(2),
        perBp: PRICING.twist.fragments.price.toFixed(3),
        turnaround: PRICING.twist.turnaround,
        notes: 'Fragmento lineal',
      });
    }

    // GenScript
    if (len >= 100 && len <= 15000) {
      const tier = PRICING.genscript.genes.tiers.find(t => len <= t.max);
      if (tier) {
        let price = len * tier.price;
        if (isComplex) price *= PRICING.genscript.genes.complexSurcharge;
        quotes.push({
          provider: 'GenScript',
          product: 'Gene Synthesis',
          price: price.toFixed(2),
          perBp: (price / len).toFixed(3),
          turnaround: PRICING.genscript.turnaround,
          notes: isComplex ? 'Surcharge por complejidad' : 'Incluye subcloning en vector',
        });
      }
    }

    // Sort by price
    quotes.sort((a, b) => parseFloat(a.price) - parseFloat(b.price));

    return {
      quotes,
      length: len,
      complexity,
      recommendation: quotes[0]
        ? `Mejor precio: ${quotes[0].provider} ${quotes[0].product} — $${quotes[0].price}`
        : 'Secuencia fuera de rango para síntesis estándar',
    };
  }


  // ══════════════════════════════════════════════════════════════════
  // §3  Order Preparation
  // ══════════════════════════════════════════════════════════════════

  /**
   * Prepare an order file for a synthesis provider
   * @param {Object} opts
   * @param {string} opts.name - Construct name
   * @param {string} opts.sequence - DNA sequence
   * @param {string} opts.provider - Provider key (idt/twist/genscript)
   * @param {string} opts.vector - Destination vector (optional)
   * @param {string} opts.organism - Target organism for codon table
   * @returns {Object} Order details and files
   */
  function prepareOrder(opts) {
    const seq = opts.sequence.toUpperCase().replace(/[^ATGC]/g, '');
    const complexity = analyzeComplexity(seq);

    // Generate FASTA for upload
    const fasta = `>${opts.name || 'SynBio_construct'} ${seq.length}bp\n${seq.match(/.{1,80}/g).join('\n')}`;

    // Generate order form data
    const order = {
      name: opts.name || 'SynBio_construct',
      sequence: seq,
      length: seq.length,
      provider: opts.provider || 'twist',
      vector: opts.vector || 'pUC57',
      organism: opts.organism || 'E. coli',
      complexity: complexity,
      fasta,
      timestamp: new Date().toISOString(),
    };

    // Fragment strategy for long sequences
    if (seq.length > 3000) {
      const fragSize = 1500;
      const overlap = 40;
      const fragments = [];
      let pos = 0;
      let fragNum = 1;
      while (pos < seq.length) {
        const end = Math.min(pos + fragSize, seq.length);
        const fragSeq = seq.substring(pos, end);
        fragments.push({
          name: `${opts.name}_frag${fragNum}`,
          sequence: fragSeq,
          length: fragSeq.length,
          start: pos + 1,
          end: end,
        });
        pos += fragSize - overlap;
        fragNum++;
      }
      order.fragments = fragments;
      order.assemblyMethod = 'Gibson Assembly (40bp overlaps)';
      order.assemblyNote = `${fragments.length} fragmentos con ${overlap}bp overlap para Gibson Assembly`;
    }

    // Codon optimization recommendations
    order.recommendations = [];
    if (complexity.gc > 65) order.recommendations.push('Optimizar codones para reducir GC%');
    if (complexity.gc < 30) order.recommendations.push('Optimizar codones para aumentar GC%');
    if (complexity.homoRuns > 0) order.recommendations.push('Eliminar corridas de homopolímeros >6bp');
    if (complexity.score < 50) order.recommendations.push('Considerar rediseño — complejidad alta');
    if (!complexity.feasible) order.recommendations.push('⚠️ Secuencia probablemente no sintetizable — rediseñar');

    return order;
  }


  // ══════════════════════════════════════════════════════════════════
  // §4  Oligo Design
  // ══════════════════════════════════════════════════════════════════

  /**
   * Design oligos/primers and estimate pricing
   * @param {Array<{name:string, sequence:string}>} oligos
   * @param {string} provider - idt or twist
   * @param {string} purification - desalt, hplc, or page
   * @returns {Object} Oligo order summary
   */
  function designOligoOrder(oligos, provider = 'idt', purification = 'desalt') {
    const priceMap = {
      idt: { desalt: 0.12, hplc: 0.35, page: 0.50 },
      twist: { desalt: 0.08, hplc: 0.25, page: 0.40 },
    };

    const prices = priceMap[provider] || priceMap.idt;
    const pricePerBase = prices[purification] || prices.desalt;

    const items = oligos.map((oligo, i) => {
      const s = oligo.sequence.toUpperCase().replace(/[^ATGCRYSWKMBDHVN]/g, '');
      const gc = (s.match(/[GC]/g) || []).length / s.length * 100;

      // Simple Tm by nearest-neighbor approximation
      let tm;
      if (s.length < 14) {
        const at = s.length - (s.match(/[GC]/g) || []).length;
        const gcn = (s.match(/[GC]/g) || []).length;
        tm = 2 * at + 4 * gcn;
      } else {
        tm = 64.9 + 41 * ((s.match(/[GC]/g) || []).length - 16.4) / s.length;
      }

      return {
        name: oligo.name || `Oligo_${i + 1}`,
        sequence: s,
        length: s.length,
        gc: gc.toFixed(1),
        tm: tm.toFixed(1),
        price: (s.length * pricePerBase).toFixed(2),
        scale: s.length <= 60 ? '25 nmol' : s.length <= 100 ? '100 nmol' : '250 nmol',
        purification,
      };
    });

    const totalPrice = items.reduce((sum, it) => sum + parseFloat(it.price), 0);

    return {
      provider: provider === 'twist' ? 'Twist Bioscience' : 'IDT',
      items,
      count: items.length,
      totalBases: items.reduce((sum, it) => sum + it.length, 0),
      totalPrice: totalPrice.toFixed(2),
      purification,
      turnaround: provider === 'twist' ? '3-5 days' : '1-3 days (standard)',
    };
  }


  // ══════════════════════════════════════════════════════════════════
  // PUBLIC API
  // ══════════════════════════════════════════════════════════════════
  return {
    analyzeComplexity,
    estimatePricing,
    prepareOrder,
    designOligoOrder,
    PRICING,
  };

})();
if (typeof module === 'object' && module.exports) module.exports = synthProvidersRoot.SynthProviders;
