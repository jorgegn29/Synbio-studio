/* ============================================================================
   SynBio Studio — NGS Engine (ngs-engine.js)

   Feature 12.3: Next-Generation Sequencing data processing & visualization

   §1   FASTQ Parser (Illumina, Nanopore, PacBio)
   §2   Quality Score Analysis (Phred33/Phred64, per-base, per-read)
   §3   Adapter Trimming (Trimmomatic / fastp CLI bridge)
   §4   Read Mapping (BWA-MEM / minimap2 CLI bridge)
   §5   SAM/BAM Parser (alignment records, CIGAR ops)
   §6   Coverage Calculator (per-base depth, sliding window)
   §7   IGV-style Coverage Viewer (Canvas 2D)
   §8   Variant Caller (simple SNP/indel from pileup)
   §9   Panel UI (5 tabs)
   §10  CSS
   §11  Public API

   Supported external tools (called via Node child_process):
   ─────────────────────────────────────────────────────────
   Trimmomatic  — v0.39+  (java -jar trimmomatic.jar)
   fastp        — v0.23+  (fastp -i input.fq -o output.fq)
   BWA          — v0.7.17+ (bwa mem ref.fa reads.fq > out.sam)
   minimap2     — v2.24+  (minimap2 -a ref.fa reads.fq > out.sam)
   samtools     — v1.15+  (samtools view/sort/index/depth)

   FASTQ format (Illumina 1.8+ / Sanger):
   ─────────────────────────────────────────
   @SEQ_ID                    ← Header (@ prefix)
   GATTTGGGGTTCAAAGCAGTATCG   ← Sequence (A/T/G/C/N)
   +                          ← Separator
   !''*((((***+))%%%++)(%%%   ← Quality (Phred+33 ASCII)

   Phred quality: Q = -10 × log10(P_error)
     Q20 = 1% error, Q30 = 0.1%, Q40 = 0.01%
     ASCII offset: Phred+33 (Sanger/Illumina 1.8+): chr(Q+33)
                   Phred+64 (Illumina 1.3-1.7): chr(Q+64)

   SAM format (Sequence Alignment/Map):
   ────────────────────────────────────
   @HD  VN:1.6  SO:coordinate              ← Header
   @SQ  SN:ref  LN:45000                   ← Reference sequences
   @RG  ID:sample1  SM:sample1             ← Read groups
   read1  0  ref  100  60  50M  *  0  0  SEQ  QUAL  NM:i:0
   QNAME FLAG RNAME POS MAPQ CIGAR RNEXT PNEXT TLEN SEQ QUAL [TAGS]

   CIGAR operations:
     M = match/mismatch, I = insertion, D = deletion,
     S = soft clip, H = hard clip, N = skipped region,
     = = sequence match, X = sequence mismatch

   SAM FLAGS:
     0x1=paired, 0x2=proper_pair, 0x4=unmapped, 0x8=mate_unmapped,
     0x10=reverse_strand, 0x20=mate_reverse, 0x40=read1, 0x80=read2,
     0x100=secondary, 0x200=not_passing_QC, 0x400=duplicate, 0x800=supplementary

   References:
   ─────────────
   - FASTQ: Cock et al. (2010) Nucleic Acids Res 38:1767
   - SAM/BAM: Li et al. (2009) Bioinformatics 25:2078
   - BWA-MEM: Li (2013) arXiv:1303.3997
   - minimap2: Li (2018) Bioinformatics 34:3094
   - fastp: Chen et al. (2018) Bioinformatics 34:i884
   - Trimmomatic: Bolger et al. (2014) Bioinformatics 30:2114
   - IGV: Robinson et al. (2011) Nature Biotechnology 29:24
   ============================================================================ */

window.NGSEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — FASTQ PARSER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // FASTQ records: 4 lines per read
  //   Line 1: @<identifier> [description]
  //   Line 2: Raw sequence (ATGCN)
  //   Line 3: + (optionally repeated identifier)
  //   Line 4: Quality string (same length as sequence)
  //
  // Supported platforms:
  //   Illumina: @INSTRUMENT:RUN:FLOWCELL:LANE:TILE:X:Y READ:FILTERED:CONTROL:INDEX
  //   Nanopore: @<UUID> runid=<hash> read=<N> ch=<N> start_time=<ISO>
  //   PacBio:   @<movie>/<zmw>/<start>_<end>
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse FASTQ text into array of read records.
   * Handles Phred+33 (Illumina 1.8+/Sanger) and Phred+64 (old Illumina).
   *
   * @param {string} text — Raw FASTQ content
   * @param {Object} opts — { maxReads, encoding }
   * @returns {Object} { reads, stats, encoding }
   */
  function parseFASTQ(text, opts = {}) {
    const maxReads = opts.maxReads || 500000;
    const lines = text.split(/\r?\n/);
    const reads = [];
    const encoding = opts.encoding || _detectPhredEncoding(text);
    const offset = encoding === 'phred64' ? 64 : 33;

    let totalBases = 0;
    let totalQ = 0;
    let gcCount = 0;
    let nCount = 0;
    const qualDist = new Array(50).fill(0);           // Q0-Q49 distribution
    const positionQuals = [];                          // per-position quality arrays
    const lengthDist = {};                             // read length distribution
    let shortestRead = Infinity;
    let longestRead = 0;

    let i = 0;
    let readCount = 0;

    while (i + 3 < lines.length && readCount < maxReads) {
      const header = lines[i].trim();
      const seq = lines[i + 1].trim();
      const sep = lines[i + 2].trim();
      const qual = lines[i + 3].trim();

      // Validate FASTQ record
      if (!header.startsWith('@')) { i++; continue; }
      if (sep !== '+' && !sep.startsWith('+')) { i++; continue; }
      if (seq.length !== qual.length) { i += 4; continue; }
      if (seq.length === 0) { i += 4; continue; }

      // Parse quality scores
      const quals = new Uint8Array(qual.length);
      let readQSum = 0;
      for (let j = 0; j < qual.length; j++) {
        const q = qual.charCodeAt(j) - offset;
        quals[j] = q;
        readQSum += q;
        totalQ += q;
        if (q >= 0 && q < 50) qualDist[q]++;

        // Per-position quality
        if (!positionQuals[j]) positionQuals[j] = { sum: 0, count: 0, q20: 0, q30: 0 };
        positionQuals[j].sum += q;
        positionQuals[j].count++;
        if (q >= 20) positionQuals[j].q20++;
        if (q >= 30) positionQuals[j].q30++;
      }

      // GC content
      for (let j = 0; j < seq.length; j++) {
        const ch = seq.charCodeAt(j) | 0x20; // lowercase
        if (ch === 0x67 || ch === 0x63) gcCount++;        // g or c
        else if (ch === 0x6E) nCount++;                    // n
      }

      totalBases += seq.length;
      const len = seq.length;
      lengthDist[len] = (lengthDist[len] || 0) + 1;
      if (len < shortestRead) shortestRead = len;
      if (len > longestRead) longestRead = len;

      // Detect platform from header
      let platform = 'unknown';
      if (header.includes(':') && header.split(':').length >= 5) platform = 'illumina';
      else if (header.includes('runid=')) platform = 'nanopore';
      else if (/\/\d+\/\d+_\d+/.test(header)) platform = 'pacbio';

      // Store read (lightweight for large files)
      if (readCount < 10000) {
        reads.push({
          id: header.slice(1).split(/\s/)[0],
          seq,
          quals,
          meanQ: readQSum / qual.length,
          length: seq.length,
          platform,
        });
      }

      readCount++;
      i += 4;
    }

    // Per-position averages
    const perBaseQuality = positionQuals.map((p, idx) => ({
      position: idx + 1,
      meanQ: p.count > 0 ? p.sum / p.count : 0,
      pctQ20: p.count > 0 ? (p.q20 / p.count) * 100 : 0,
      pctQ30: p.count > 0 ? (p.q30 / p.count) * 100 : 0,
    }));

    const stats = {
      totalReads: readCount,
      totalBases,
      meanReadLength: readCount > 0 ? totalBases / readCount : 0,
      shortestRead: shortestRead === Infinity ? 0 : shortestRead,
      longestRead,
      meanQuality: totalBases > 0 ? totalQ / totalBases : 0,
      gcContent: totalBases > 0 ? (gcCount / (totalBases - nCount)) * 100 : 0,
      nContent: totalBases > 0 ? (nCount / totalBases) * 100 : 0,
      q20Pct: qualDist.slice(20).reduce((a, b) => a + b, 0) / Math.max(totalBases, 1) * 100,
      q30Pct: qualDist.slice(30).reduce((a, b) => a + b, 0) / Math.max(totalBases, 1) * 100,
      qualDist,
      perBaseQuality,
      lengthDist,
      encoding,
    };

    _log(`FASTQ: ${readCount.toLocaleString()} reads, ${totalBases.toLocaleString()} bases, Q̄=${stats.meanQuality.toFixed(1)}, GC=${stats.gcContent.toFixed(1)}%`, 'success');
    return { reads, stats, encoding };
  }

  /**
   * Auto-detect Phred encoding from quality string characters.
   * Phred+33: ASCII 33-74 (! to J)  — Sanger/Illumina 1.8+
   * Phred+64: ASCII 64-104 (@ to h) — old Illumina 1.3-1.7
   */
  function _detectPhredEncoding(text) {
    const lines = text.split(/\r?\n/);
    let minChar = 127;
    let maxChar = 0;
    let checked = 0;

    for (let i = 3; i < lines.length && checked < 1000; i += 4) {
      const qual = lines[i];
      if (!qual) continue;
      for (let j = 0; j < qual.length; j++) {
        const c = qual.charCodeAt(j);
        if (c < minChar) minChar = c;
        if (c > maxChar) maxChar = c;
      }
      checked++;
    }

    // If min < 59, must be Phred+33; if min >= 64, likely Phred+64
    if (minChar < 59) return 'phred33';
    if (minChar >= 64) return 'phred64';
    return 'phred33'; // default
  }

  /**
   * Write reads back to FASTQ format string.
   */
  function writeFASTQ(reads, encoding) {
    const offset = encoding === 'phred64' ? 64 : 33;
    const out = [];
    for (const r of reads) {
      out.push(`@${r.id}`);
      out.push(r.seq);
      out.push('+');
      const qualStr = Array.from(r.quals).map(q => String.fromCharCode(q + offset)).join('');
      out.push(qualStr);
    }
    return out.join('\n') + '\n';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — QUALITY SCORE ANALYSIS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // FastQC-compatible quality metrics:
  //   - Per base sequence quality (box plot at each position)
  //   - Per sequence quality scores (histogram)
  //   - Per base sequence content (A/T/G/C% per position)
  //   - GC content distribution
  //   - Sequence length distribution
  //   - Sequence duplication levels
  //   - Overrepresented sequences (adapter contamination)
  //   - Adapter content detection
  // ═══════════════════════════════════════════════════════════════════════════

  // Common sequencing adapters (Illumina, TruSeq, Nextera)
  const ADAPTERS = {
    'Illumina Universal': 'AGATCGGAAGAG',
    'TruSeq Adapter, Index 1': 'GATCGGAAGAGCACACGTCTGAACTCCAGTCA',
    'TruSeq Adapter, Index 2': 'AGATCGGAAGAGCGTCGTGTAGGGAAAGAGTGT',
    'Nextera Transposase 1': 'TCGTCGGCAGCGTCAGATGTGTATAAGAGACAG',
    'Nextera Transposase 2': 'GTCTCGTGGGCTCGGAGATGTGTATAAGAGACAG',
    'PacBio SMRTbell': 'ATCTCTCTCTTTTCCTCCTCCTCCGTTGTTGTTGTTGAGAGAGAT',
    'Nanopore Ligation': 'AATGTACTTCGTTCAGTTACGTATTGCT',
  };

  /**
   * Detect adapter contamination in reads.
   * Scans 3' end of reads for adapter k-mer matches.
   * @returns {Object} { adapter_name: { count, pct, positions } }
   */
  function detectAdapters(reads, opts = {}) {
    const kmerLen = opts.kmerLen || 12;
    const minReads = opts.minReads || 100;
    const sampleSize = Math.min(reads.length, opts.sampleSize || 10000);
    const results = {};

    for (const [name, seq] of Object.entries(ADAPTERS)) {
      const kmer = seq.slice(0, kmerLen);
      let count = 0;
      const positions = new Array(200).fill(0);

      for (let i = 0; i < sampleSize; i++) {
        const read = reads[i];
        if (!read) break;
        const idx = read.seq.indexOf(kmer);
        if (idx >= 0) {
          count++;
          if (idx < positions.length) positions[idx]++;
        }
      }

      if (count > 0) {
        results[name] = {
          count,
          pct: (count / sampleSize) * 100,
          positions: positions.slice(0, Math.max(...positions.map((v, i) => v > 0 ? i : 0)) + 10),
          sequence: seq,
        };
      }
    }

    return results;
  }

  /**
   * Calculate per-base sequence content (A/T/G/C percentages).
   */
  function perBaseContent(reads, maxPos) {
    const limit = maxPos || 300;
    const bases = { A: new Float64Array(limit), T: new Float64Array(limit), G: new Float64Array(limit), C: new Float64Array(limit), N: new Float64Array(limit) };
    const counts = new Float64Array(limit);

    const n = Math.min(reads.length, 10000);
    for (let i = 0; i < n; i++) {
      const seq = reads[i].seq;
      for (let j = 0; j < seq.length && j < limit; j++) {
        const ch = seq[j].toUpperCase();
        if (bases[ch]) bases[ch][j]++;
        counts[j]++;
      }
    }

    const result = [];
    for (let j = 0; j < limit; j++) {
      if (counts[j] === 0) break;
      result.push({
        position: j + 1,
        A: (bases.A[j] / counts[j]) * 100,
        T: (bases.T[j] / counts[j]) * 100,
        G: (bases.G[j] / counts[j]) * 100,
        C: (bases.C[j] / counts[j]) * 100,
        N: (bases.N[j] / counts[j]) * 100,
      });
    }
    return result;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — ADAPTER TRIMMING (Trimmomatic / fastp CLI bridge)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Trimmomatic (Java):
  //   java -jar trimmomatic-0.39.jar SE -phred33 input.fq output.fq \
  //     ILLUMINACLIP:adapters.fa:2:30:10 LEADING:3 TRAILING:3 \
  //     SLIDINGWINDOW:4:15 MINLEN:36
  //
  // fastp (C++, faster):
  //   fastp -i input.fq -o output.fq \
  //     --detect_adapter_for_pe --cut_front --cut_tail \
  //     --cut_window_size 4 --cut_mean_quality 15 \
  //     --length_required 36 --html report.html --json report.json
  //
  // Both tools: input FASTQ → trimmed FASTQ + report
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Software-based quality/adapter trimming (no external tools needed).
   * Applies: leading/trailing Q trim, sliding window, min length, adapter clip.
   */
  function trimReads(reads, opts = {}) {
    const leadingQ = opts.leading || 3;
    const trailingQ = opts.trailing || 3;
    const windowSize = opts.windowSize || 4;
    const windowQ = opts.windowQuality || 15;
    const minLen = opts.minLen || 36;
    const adapterSeq = opts.adapter || '';
    const adapterMismatches = opts.adapterMismatches || 2;

    const trimmed = [];
    let dropped = 0;
    let adapterClipped = 0;
    let totalBasesBefore = 0;
    let totalBasesAfter = 0;

    for (const read of reads) {
      let seq = read.seq;
      let quals = Array.from(read.quals);
      totalBasesBefore += seq.length;

      // Adapter clipping (3' end)
      if (adapterSeq && adapterSeq.length >= 8) {
        const clipPos = _findAdapterPosition(seq, adapterSeq, adapterMismatches);
        if (clipPos >= 0) {
          seq = seq.slice(0, clipPos);
          quals = quals.slice(0, clipPos);
          adapterClipped++;
        }
      }

      // Leading quality trim
      let start = 0;
      while (start < quals.length && quals[start] < leadingQ) start++;

      // Trailing quality trim
      let end = quals.length;
      while (end > start && quals[end - 1] < trailingQ) end--;

      // Sliding window quality trim
      for (let w = start; w <= end - windowSize; w++) {
        let wSum = 0;
        for (let k = 0; k < windowSize; k++) wSum += quals[w + k];
        if (wSum / windowSize < windowQ) {
          end = w;
          break;
        }
      }

      seq = seq.slice(start, end);
      quals = quals.slice(start, end);

      // Min length filter
      if (seq.length < minLen) {
        dropped++;
        continue;
      }

      totalBasesAfter += seq.length;
      trimmed.push({
        id: read.id,
        seq,
        quals: new Uint8Array(quals),
        meanQ: quals.reduce((a, b) => a + b, 0) / quals.length,
        length: seq.length,
        platform: read.platform,
      });
    }

    const report = {
      inputReads: reads.length,
      outputReads: trimmed.length,
      dropped,
      dropRate: (dropped / Math.max(reads.length, 1)) * 100,
      adapterClipped,
      adapterClipRate: (adapterClipped / Math.max(reads.length, 1)) * 100,
      totalBasesBefore,
      totalBasesAfter,
      basesRemoved: totalBasesBefore - totalBasesAfter,
      baseRetentionPct: (totalBasesAfter / Math.max(totalBasesBefore, 1)) * 100,
    };

    _log(`Trim: ${trimmed.length}/${reads.length} reads retained (${report.dropRate.toFixed(1)}% dropped), ${report.adapterClipRate.toFixed(1)}% adapter-clipped`, 'success');
    return { reads: trimmed, report };
  }

  function _findAdapterPosition(seq, adapter, maxMismatches) {
    const seedLen = Math.min(8, adapter.length);
    const seed = adapter.slice(0, seedLen);

    for (let i = seq.length - seedLen; i >= 0; i--) {
      // Quick seed check
      let mismatches = 0;
      for (let j = 0; j < seedLen; j++) {
        if (seq[i + j] !== seed[j]) mismatches++;
        if (mismatches > maxMismatches) break;
      }
      if (mismatches <= maxMismatches) {
        // Extend match
        const extLen = Math.min(adapter.length, seq.length - i);
        let extMis = 0;
        for (let j = 0; j < extLen; j++) {
          if (seq[i + j] !== adapter[j]) extMis++;
        }
        if (extMis <= maxMismatches + Math.floor(extLen / 10)) return i;
      }
    }
    return -1;
  }

  /**
   * Call external trimmer (Trimmomatic or fastp) via Node child_process.
   * Returns Promise that resolves with trimmer stdout/stderr + output path.
   */
  async function callExternalTrimmer(inputPath, outputPath, opts = {}) {
    const tool = opts.tool || 'fastp'; // 'fastp' or 'trimmomatic'

    const { exec } = _requireNode('child_process');
    const fs = _requireNode('fs');
    const path = _requireNode('path');

    if (!fs.existsSync(inputPath)) throw new Error(`Input file not found: ${inputPath}`);

    let cmd;

    if (tool === 'fastp') {
      // fastp auto-detects SE/PE, detects adapters, outputs HTML+JSON report
      const reportHtml = outputPath.replace(/\.\w+$/, '_fastp.html');
      const reportJson = outputPath.replace(/\.\w+$/, '_fastp.json');
      const qualFilter = opts.minQuality || 15;
      const lenFilter = opts.minLen || 36;
      const threads = opts.threads || 4;

      cmd = `fastp -i "${inputPath}" -o "${outputPath}" ` +
        `--detect_adapter_for_pe ` +
        `--cut_front --cut_tail ` +
        `--cut_window_size ${opts.windowSize || 4} ` +
        `--cut_mean_quality ${qualFilter} ` +
        `--length_required ${lenFilter} ` +
        `--thread ${threads} ` +
        `--html "${reportHtml}" --json "${reportJson}"`;

    } else if (tool === 'trimmomatic') {
      // Trimmomatic requires Java
      const jar = opts.trimmomaticJar || 'trimmomatic.jar';
      const adapterFile = opts.adapterFile || '';
      const clipParams = adapterFile ? `ILLUMINACLIP:${adapterFile}:2:30:10 ` : '';
      const leading = opts.leading || 3;
      const trailing = opts.trailing || 3;
      const windowSize = opts.windowSize || 4;
      const windowQ = opts.minQuality || 15;
      const minLen = opts.minLen || 36;

      cmd = `java -jar "${jar}" SE -phred33 "${inputPath}" "${outputPath}" ` +
        `${clipParams}LEADING:${leading} TRAILING:${trailing} ` +
        `SLIDINGWINDOW:${windowSize}:${windowQ} MINLEN:${minLen}`;
    } else {
      throw new Error(`Unknown trimmer: ${tool}. Use 'fastp' or 'trimmomatic'.`);
    }

    _log(`Running: ${cmd}`, 'info');
    _setStatus(`Ejecutando ${tool}…`);

    return new Promise((resolve, reject) => {
      exec(cmd, { maxBuffer: 50 * 1024 * 1024, timeout: 600000 }, (error, stdout, stderr) => {
        if (error && error.code !== 0) {
          _log(`${tool} error: ${error.message}`, 'error');
          reject(new Error(`${tool} failed: ${stderr || error.message}`));
          return;
        }

        _log(`${tool} completed: ${outputPath}`, 'success');

        // Try to parse fastp JSON report
        let report = null;
        if (tool === 'fastp') {
          try {
            const jsonPath = outputPath.replace(/\.\w+$/, '_fastp.json');
            if (fs.existsSync(jsonPath)) {
              report = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
            }
          } catch (e) { /* ignore */ }
        }

        resolve({ stdout, stderr, outputPath, report });
      });
    });
  }

  /**
   * Check which NGS tools are available in PATH.
   */
  async function detectInstalledTools() {
    const tools = {};
    const { execSync } = _requireNode('child_process');

    const checks = [
      { name: 'fastp', cmd: 'fastp --version', regex: /fastp\s+([\d.]+)/i },
      { name: 'trimmomatic', cmd: 'java -jar trimmomatic.jar -version', regex: /(\d+\.\d+)/ },
      { name: 'bwa', cmd: 'bwa 2>&1', regex: /Version:\s*([\d.]+)/i },
      { name: 'minimap2', cmd: 'minimap2 --version', regex: /([\d.]+)/ },
      { name: 'samtools', cmd: 'samtools --version', regex: /samtools\s+([\d.]+)/i },
    ];

    for (const check of checks) {
      try {
        const out = execSync(check.cmd, { timeout: 10000, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
        const match = out.match(check.regex);
        tools[check.name] = { installed: true, version: match ? match[1] : 'unknown' };
      } catch {
        tools[check.name] = { installed: false, version: null };
      }
    }

    return tools;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — READ MAPPING (BWA-MEM / minimap2 CLI bridge)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // BWA-MEM algorithm (Li, 2013):
  //   1. Seed with SMEM (super-maximal exact matches) via FM-index
  //   2. Extend seeds with Smith-Waterman (SSE2 vectorized)
  //   3. Chain seeds and select best chains
  //   4. Output SAM alignment records
  //
  // minimap2 algorithm (Li, 2018):
  //   1. Collect minimizer seeds from query
  //   2. Find matches against target minimizer index
  //   3. Chain: find co-linear anchor sets (dynamic programming)
  //   4. Base-level alignment with KSW2 (Suzuki-Kasahara)
  //
  // Usage:
  //   bwa index ref.fa                      ← Build FM-index
  //   bwa mem -t 4 ref.fa reads.fq > out.sam
  //
  //   minimap2 -d ref.mmi ref.fa            ← Build minimizer index
  //   minimap2 -a -t 4 ref.fa reads.fq > out.sam
  //
  //   samtools sort out.sam -o out.sorted.bam
  //   samtools index out.sorted.bam
  //   samtools depth out.sorted.bam > coverage.txt
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Call external mapper (bwa mem or minimap2) + samtools sort/index.
   */
  async function callExternalMapper(refPath, readsPath, outputPrefix, opts = {}) {
    const tool = opts.tool || 'minimap2';
    const threads = opts.threads || 4;

    const { exec, execSync } = _requireNode('child_process');
    const fs = _requireNode('fs');

    if (!fs.existsSync(refPath)) throw new Error(`Reference not found: ${refPath}`);
    if (!fs.existsSync(readsPath)) throw new Error(`Reads not found: ${readsPath}`);

    const samPath = `${outputPrefix}.sam`;
    const bamPath = `${outputPrefix}.sorted.bam`;
    const depthPath = `${outputPrefix}.depth.txt`;

    let mapCmd;
    if (tool === 'minimap2') {
      // minimap2: preset sr for short reads, map-ont for nanopore, map-hifi for PacBio
      const preset = opts.preset || 'sr';
      mapCmd = `minimap2 -a -t ${threads} --preset ${preset} "${refPath}" "${readsPath}" > "${samPath}"`;
    } else if (tool === 'bwa') {
      // Check if index exists, if not, create it
      if (!fs.existsSync(refPath + '.bwt')) {
        _log('Building BWA index…', 'info');
        _setStatus('Construyendo índice BWA…');
        execSync(`bwa index "${refPath}"`, { timeout: 300000 });
      }
      mapCmd = `bwa mem -t ${threads} "${refPath}" "${readsPath}" > "${samPath}"`;
    } else {
      throw new Error(`Unknown mapper: ${tool}. Use 'minimap2' or 'bwa'.`);
    }

    _log(`Mapping: ${mapCmd}`, 'info');
    _setStatus(`Mapeando con ${tool}…`);

    return new Promise((resolve, reject) => {
      exec(mapCmd, { maxBuffer: 100 * 1024 * 1024, timeout: 1800000 }, (error, stdout, stderr) => {
        if (error) {
          reject(new Error(`${tool} failed: ${stderr || error.message}`));
          return;
        }

        _log(`Mapping complete, sorting with samtools…`, 'info');
        _setStatus('Ordenando BAM con samtools…');

        // Sort + index + depth
        const pipeline = [
          `samtools sort -@ ${threads} "${samPath}" -o "${bamPath}"`,
          `samtools index "${bamPath}"`,
          `samtools depth -a "${bamPath}" > "${depthPath}"`,
        ];

        let step = 0;
        const runNext = () => {
          if (step >= pipeline.length) {
            _log(`Pipeline complete: ${bamPath}`, 'success');

            // Parse flagstat for mapping stats
            try {
              const flagstat = execSync(`samtools flagstat "${bamPath}"`, { encoding: 'utf8', timeout: 30000 });
              const stats = _parseFlagstat(flagstat);

              // Read depth
              let depthData = null;
              if (fs.existsSync(depthPath)) {
                depthData = _parseDepthFile(fs.readFileSync(depthPath, 'utf8'));
              }

              resolve({ bamPath, samPath, depthPath, stats, depthData, flagstat });
            } catch (e) {
              resolve({ bamPath, samPath, depthPath, stats: null, depthData: null });
            }
            return;
          }

          exec(pipeline[step], { maxBuffer: 100 * 1024 * 1024, timeout: 600000 }, (err) => {
            if (err) {
              reject(new Error(`samtools step ${step} failed: ${err.message}`));
              return;
            }
            step++;
            runNext();
          });
        };

        runNext();
      });
    });
  }

  function _parseFlagstat(text) {
    const stats = {};
    const lines = text.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^(\d+)\s+\+\s+\d+\s+(.*)/);
      if (!m) continue;
      const count = parseInt(m[1]);
      const desc = m[2].trim().toLowerCase();
      if (desc.includes('in total')) stats.total = count;
      else if (desc.includes('mapped') && !desc.includes('mate')) stats.mapped = count;
      else if (desc.includes('paired in sequencing')) stats.paired = count;
      else if (desc.includes('properly paired')) stats.properlyPaired = count;
      else if (desc.includes('duplicates')) stats.duplicates = count;
      else if (desc.includes('secondary')) stats.secondary = count;
      else if (desc.includes('supplementary')) stats.supplementary = count;
    }
    if (stats.total && stats.mapped) stats.mappedPct = (stats.mapped / stats.total) * 100;
    return stats;
  }

  function _parseDepthFile(text) {
    // samtools depth format: contig\tpos\tdepth
    const lines = text.split(/\r?\n/);
    const contigs = {};
    for (const line of lines) {
      if (!line) continue;
      const parts = line.split('\t');
      const contig = parts[0];
      const pos = parseInt(parts[1]);
      const depth = parseInt(parts[2]);
      if (!contigs[contig]) contigs[contig] = [];
      contigs[contig].push({ pos, depth });
    }
    return contigs;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — SAM PARSER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // SAM specification v1.6 (samtools.github.io/hts-specs/SAMv1.pdf)
  // Mandatory fields per alignment line:
  //   QNAME FLAG RNAME POS MAPQ CIGAR RNEXT PNEXT TLEN SEQ QUAL
  // Optional tags: NM:i, MD:Z, AS:i, XS:i, SA:Z, etc.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Parse SAM text into structured alignment records.
   */
  function parseSAM(text, opts = {}) {
    const maxRecords = opts.maxRecords || 100000;
    const lines = text.split(/\r?\n/);

    const header = { HD: null, SQ: [], RG: [], PG: [] };
    const alignments = [];
    let totalReads = 0;
    let mapped = 0;
    let unmapped = 0;

    for (const line of lines) {
      if (!line) continue;

      // Header lines
      if (line.startsWith('@')) {
        if (line.startsWith('@HD')) {
          const tags = _parseSAMTags(line.slice(4));
          header.HD = tags;
        } else if (line.startsWith('@SQ')) {
          const tags = _parseSAMTags(line.slice(4));
          header.SQ.push({ name: tags.SN, length: parseInt(tags.LN) || 0 });
        } else if (line.startsWith('@RG')) {
          header.RG.push(_parseSAMTags(line.slice(4)));
        } else if (line.startsWith('@PG')) {
          header.PG.push(_parseSAMTags(line.slice(4)));
        }
        continue;
      }

      totalReads++;
      if (alignments.length >= maxRecords) continue;

      const fields = line.split('\t');
      if (fields.length < 11) continue;

      const flag = parseInt(fields[1]) || 0;
      const isUnmapped = (flag & 0x4) !== 0;
      if (isUnmapped) { unmapped++; continue; }
      mapped++;

      const pos = parseInt(fields[3]) || 0;
      const mapq = parseInt(fields[4]) || 0;
      const cigarStr = fields[5];
      const seq = fields[9];

      const cigar = _parseCIGAR(cigarStr);
      const alignLen = cigar.reduce((sum, op) => {
        if ('MDN=X'.includes(op.op)) return sum + op.len;
        return sum;
      }, 0);

      // Extract NM tag (edit distance)
      let nm = 0;
      for (let i = 11; i < fields.length; i++) {
        if (fields[i].startsWith('NM:i:')) nm = parseInt(fields[i].slice(5));
      }

      alignments.push({
        qname: fields[0],
        flag,
        rname: fields[2],
        pos,
        mapq,
        cigar: cigarStr,
        cigarOps: cigar,
        rnext: fields[6],
        pnext: parseInt(fields[7]) || 0,
        tlen: parseInt(fields[8]) || 0,
        seq,
        qual: fields[10],
        alignLen,
        end: pos + alignLen - 1,
        nm,
        isReverse: (flag & 0x10) !== 0,
        isPaired: (flag & 0x1) !== 0,
        isSecondary: (flag & 0x100) !== 0,
        isDuplicate: (flag & 0x400) !== 0,
        isSupplementary: (flag & 0x800) !== 0,
      });
    }

    _log(`SAM: ${totalReads} reads total, ${mapped} mapped, ${unmapped} unmapped, ${header.SQ.length} ref seqs`, 'success');
    return { header, alignments, stats: { totalReads, mapped, unmapped, mappedPct: (mapped / Math.max(totalReads, 1)) * 100 } };
  }

  function _parseSAMTags(str) {
    const tags = {};
    for (const part of str.split('\t')) {
      const [key, ...rest] = part.split(':');
      tags[key] = rest.join(':');
    }
    return tags;
  }

  function _parseCIGAR(cigar) {
    if (cigar === '*') return [];
    const ops = [];
    const re = /(\d+)([MIDNSHP=X])/g;
    let m;
    while ((m = re.exec(cigar)) !== null) {
      ops.push({ len: parseInt(m[1]), op: m[2] });
    }
    return ops;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — COVERAGE CALCULATOR
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Computes per-base depth from alignment records using CIGAR operations.
  // For each alignment:
  //   M/=/X → increment depth at reference positions
  //   D/N   → skip reference positions (gap in read, no depth)
  //   I/S/H → skip query bases, no reference consumption
  //
  // Coverage statistics:
  //   - Mean depth, median depth
  //   - Breadth of coverage (% of reference with depth ≥ N)
  //   - Uniformity (CV of depth)
  //   - Coverage histogram
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Calculate per-base coverage from alignments.
   * @param {Array} alignments — from parseSAM
   * @param {number} refLength — reference sequence length
   * @param {string} contigName — filter to this contig (optional)
   */
  function calculateCoverage(alignments, refLength, contigName) {
    const depth = new Uint32Array(refLength);

    for (const aln of alignments) {
      if (aln.isSecondary || aln.isDuplicate || aln.isSupplementary) continue;
      if (contigName && aln.rname !== contigName) continue;

      let refPos = aln.pos - 1; // 0-based
      for (const op of aln.cigarOps) {
        if (op.op === 'M' || op.op === '=' || op.op === 'X') {
          for (let k = 0; k < op.len; k++) {
            if (refPos + k < refLength) depth[refPos + k]++;
          }
          refPos += op.len;
        } else if (op.op === 'D' || op.op === 'N') {
          refPos += op.len;
        }
        // I, S, H, P → don't consume reference
      }
    }

    // Stats
    const nonZero = [];
    let coveredBases = 0;
    for (let i = 0; i < refLength; i++) {
      if (depth[i] > 0) {
        coveredBases++;
        nonZero.push(depth[i]);
      }
    }
    nonZero.sort((a, b) => a - b);

    const sum = nonZero.reduce((a, b) => a + b, 0);
    const mean = nonZero.length > 0 ? sum / nonZero.length : 0;
    const median = nonZero.length > 0 ? nonZero[Math.floor(nonZero.length / 2)] : 0;
    const maxDepth = nonZero.length > 0 ? nonZero[nonZero.length - 1] : 0;
    const sd = nonZero.length > 1 ? Math.sqrt(nonZero.reduce((s, v) => s + (v - mean) ** 2, 0) / (nonZero.length - 1)) : 0;

    // Breadth of coverage at various thresholds
    const breadth = {};
    for (const t of [1, 5, 10, 20, 30, 50, 100]) {
      let count = 0;
      for (let i = 0; i < refLength; i++) { if (depth[i] >= t) count++; }
      breadth[`${t}x`] = (count / refLength) * 100;
    }

    // Binned coverage for display (sliding window)
    const binSize = Math.max(1, Math.ceil(refLength / 2000));
    const binned = [];
    for (let i = 0; i < refLength; i += binSize) {
      let bSum = 0;
      let bMax = 0;
      const bEnd = Math.min(i + binSize, refLength);
      for (let j = i; j < bEnd; j++) {
        bSum += depth[j];
        if (depth[j] > bMax) bMax = depth[j];
      }
      binned.push({
        start: i + 1,
        end: bEnd,
        mean: bSum / (bEnd - i),
        max: bMax,
      });
    }

    return {
      depth,
      binned,
      stats: {
        refLength,
        coveredBases,
        breadthPct: (coveredBases / refLength) * 100,
        meanDepth: mean,
        medianDepth: median,
        maxDepth,
        sd,
        cv: mean > 0 ? (sd / mean) * 100 : 0,
        breadth,
      },
    };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — IGV-STYLE COVERAGE VIEWER (Canvas 2D)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Inspired by IGV (Integrative Genomics Viewer, Robinson et al. 2011):
  //   - Coverage track (filled area chart of depth)
  //   - Read alignment tracks (colored bars per read)
  //   - Reference sequence track (A/T/G/C colored)
  //   - Navigation: zoom, pan, click-to-center
  //   - Regions: highlight genes, features, primers
  //
  // Canvas rendering for performance with high-depth data (>10000x)
  // ═══════════════════════════════════════════════════════════════════════════

  let _viewState = {
    start: 1,
    end: 1000,
    refLength: 0,
    contig: '',
    coverageData: null,
    alignments: null,
    refSeq: '',
    features: [],
  };

  /**
   * Render IGV-like coverage viewer on a canvas.
   */
  function renderIGVCoverage(canvas, coverageData, alignments, opts = {}) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    const viewStart = opts.start || _viewState.start;
    const viewEnd = opts.end || _viewState.end;
    const refSeq = opts.refSeq || _viewState.refSeq;
    const features = opts.features || _viewState.features;

    const viewLen = viewEnd - viewStart + 1;

    // Track heights
    const headerH = 20;
    const rulerH = 18;
    const coverageH = 100;
    const featureH = features.length > 0 ? 22 : 0;
    const refSeqH = viewLen <= 200 ? 16 : 0;
    const readTrackTop = headerH + rulerH + coverageH + featureH + refSeqH + 2;
    const readTrackH = H - readTrackTop - 2;

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const pxPerBase = W / viewLen;

    // ── Ruler track ──────────────────────────────────
    ctx.fillStyle = '#161b22';
    ctx.fillRect(0, headerH, W, rulerH);

    ctx.fillStyle = '#6e7681';
    ctx.font = '9px "Courier New", monospace';
    ctx.textAlign = 'center';

    const tickInterval = _niceTickInterval(viewLen, W / 60);
    for (let pos = Math.ceil(viewStart / tickInterval) * tickInterval; pos <= viewEnd; pos += tickInterval) {
      const x = (pos - viewStart) * pxPerBase;
      ctx.fillStyle = '#21262d';
      ctx.fillRect(x, headerH, 1, rulerH);
      ctx.fillStyle = '#6e7681';
      ctx.fillText(_formatPos(pos), x, headerH + 13);
    }

    // ── Coverage track ───────────────────────────────
    const covTop = headerH + rulerH;
    ctx.fillStyle = '#161b22';
    ctx.fillRect(0, covTop, W, coverageH);

    if (coverageData) {
      const depth = coverageData.depth;
      // Find max depth in view
      let maxD = 1;
      for (let pos = viewStart - 1; pos < viewEnd && pos < depth.length; pos++) {
        if (pos >= 0 && depth[pos] > maxD) maxD = depth[pos];
      }

      // Draw coverage area
      ctx.beginPath();
      ctx.moveTo(0, covTop + coverageH);
      for (let px = 0; px < W; px++) {
        const pos = Math.floor(viewStart + px / pxPerBase) - 1;
        const d = (pos >= 0 && pos < depth.length) ? depth[pos] : 0;
        const y = covTop + coverageH - (d / maxD) * (coverageH - 4);
        ctx.lineTo(px, y);
      }
      ctx.lineTo(W, covTop + coverageH);
      ctx.closePath();

      // Gradient fill
      const grad = ctx.createLinearGradient(0, covTop, 0, covTop + coverageH);
      grad.addColorStop(0, 'rgba(88, 166, 255, 0.6)');
      grad.addColorStop(1, 'rgba(88, 166, 255, 0.05)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Outline
      ctx.strokeStyle = '#58a6ff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, covTop + coverageH);
      for (let px = 0; px < W; px++) {
        const pos = Math.floor(viewStart + px / pxPerBase) - 1;
        const d = (pos >= 0 && pos < depth.length) ? depth[pos] : 0;
        const y = covTop + coverageH - (d / maxD) * (coverageH - 4);
        ctx.lineTo(px, y);
      }
      ctx.stroke();

      // Depth axis labels
      ctx.fillStyle = '#6e7681';
      ctx.font = '8px "Segoe UI", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${maxD}×`, 3, covTop + 10);
      ctx.fillText('0×', 3, covTop + coverageH - 2);

      // Mean line
      const meanY = covTop + coverageH - (coverageData.stats.meanDepth / maxD) * (coverageH - 4);
      ctx.strokeStyle = '#f0883e';
      ctx.lineWidth = 0.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(0, meanY); ctx.lineTo(W, meanY); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#f0883e';
      ctx.fillText(`μ=${coverageData.stats.meanDepth.toFixed(0)}×`, W - 60, meanY - 2);
    }

    // ── Feature track ────────────────────────────────
    if (features.length > 0) {
      const ftTop = covTop + coverageH;
      ctx.fillStyle = '#0d1117';
      ctx.fillRect(0, ftTop, W, featureH);

      const featureColors = { gene: '#3fb950', CDS: '#58a6ff', promoter: '#d29922', terminator: '#f85149', primer: '#bc8cff', misc: '#6e7681' };

      for (const f of features) {
        if (f.end < viewStart || f.start > viewEnd) continue;
        const x1 = Math.max(0, (f.start - viewStart) * pxPerBase);
        const x2 = Math.min(W, (f.end - viewStart + 1) * pxPerBase);
        const color = featureColors[f.type] || featureColors.misc;

        ctx.fillStyle = color + '55';
        ctx.fillRect(x1, ftTop + 3, x2 - x1, 14);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.strokeRect(x1, ftTop + 3, x2 - x1, 14);

        if (x2 - x1 > 20) {
          ctx.fillStyle = '#e6edf3';
          ctx.font = '8px "Segoe UI", sans-serif';
          ctx.textAlign = 'left';
          const label = f.name || f.type;
          ctx.fillText(label, x1 + 2, ftTop + 14, x2 - x1 - 4);
        }
      }
    }

    // ── Reference sequence track ─────────────────────
    if (refSeq && viewLen <= 200) {
      const rsTop = covTop + coverageH + featureH;
      const baseColors = { A: '#3fb950', T: '#f85149', G: '#d29922', C: '#58a6ff', N: '#484f58' };

      for (let pos = viewStart; pos <= viewEnd && pos <= refSeq.length; pos++) {
        const base = refSeq[pos - 1]?.toUpperCase() || 'N';
        const x = (pos - viewStart) * pxPerBase;
        ctx.fillStyle = baseColors[base] || '#484f58';
        ctx.font = `${Math.min(12, pxPerBase * 0.8)}px "Courier New", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(base, x + pxPerBase / 2, rsTop + 12);
      }
    }

    // ── Read alignment tracks ────────────────────────
    if (alignments && alignments.length > 0) {
      const readH = 5;
      const readGap = 1;
      const maxRows = Math.floor(readTrackH / (readH + readGap));

      // Filter visible alignments
      const visible = alignments.filter(a => a.end >= viewStart && a.pos <= viewEnd && !a.isSecondary && !a.isSupplementary);

      // Pack reads into rows (greedy left-to-right)
      const rows = [];
      for (const aln of visible) {
        let placed = false;
        for (let r = 0; r < rows.length && r < maxRows; r++) {
          if (aln.pos > rows[r]) {
            rows[r] = aln.end + 2;
            _drawRead(ctx, aln, viewStart, pxPerBase, readTrackTop + r * (readH + readGap), readH);
            placed = true;
            break;
          }
        }
        if (!placed && rows.length < maxRows) {
          rows.push(aln.end + 2);
          _drawRead(ctx, aln, viewStart, pxPerBase, readTrackTop + (rows.length - 1) * (readH + readGap), readH);
        }
      }

      // Overflow indicator
      if (visible.length > maxRows * 10) {
        ctx.fillStyle = '#6e7681';
        ctx.font = '8px "Segoe UI", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`${visible.length} reads`, W - 4, H - 4);
      }
    }

    // ── Header ──────────────────────────────────────
    ctx.fillStyle = '#161b22';
    ctx.fillRect(0, 0, W, headerH);
    ctx.fillStyle = '#e6edf3';
    ctx.font = 'bold 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    const contigLabel = opts.contig || _viewState.contig || 'reference';
    ctx.fillText(`${contigLabel}:${_formatPos(viewStart)}-${_formatPos(viewEnd)} (${_formatPos(viewLen)} bp)`, 4, 13);

    if (coverageData) {
      ctx.fillStyle = '#8b949e';
      ctx.font = '9px "Segoe UI", sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(
        `Depth: μ=${coverageData.stats.meanDepth.toFixed(1)}× | Med=${coverageData.stats.medianDepth}× | Max=${coverageData.stats.maxDepth}× | Breadth=${coverageData.stats.breadthPct.toFixed(1)}%`,
        W - 4, 13
      );
    }
  }

  function _drawRead(ctx, aln, viewStart, pxPerBase, y, h) {
    const x1 = Math.max(0, (aln.pos - viewStart) * pxPerBase);
    const x2 = (aln.end - viewStart + 1) * pxPerBase;
    const w = Math.max(1, x2 - x1);

    // Color by strand
    const color = aln.isReverse ? '#f47067' : '#58a6ff';
    const alpha = Math.min(1, aln.mapq / 60);
    ctx.globalAlpha = 0.3 + alpha * 0.7;
    ctx.fillStyle = color;
    ctx.fillRect(x1, y, w, h);

    // Direction arrow for wider reads
    if (w > 8) {
      ctx.fillStyle = aln.isReverse ? '#161b22' : '#161b22';
      ctx.beginPath();
      if (aln.isReverse) {
        ctx.moveTo(x1, y + h / 2);
        ctx.lineTo(x1 + 3, y);
        ctx.lineTo(x1 + 3, y + h);
      } else {
        ctx.moveTo(x2, y + h / 2);
        ctx.lineTo(x2 - 3, y);
        ctx.lineTo(x2 - 3, y + h);
      }
      ctx.fill();
    }

    // Mismatches (shown when zoomed in enough)
    if (pxPerBase > 3 && aln.nm > 0) {
      // We would need MD tag or reference to show exact mismatches
      // For now, indicate NM count
    }

    ctx.globalAlpha = 1;
  }

  function _niceTickInterval(range, maxTicks) {
    const rough = range / maxTicks;
    const mag = Math.pow(10, Math.floor(Math.log10(rough)));
    const norm = rough / mag;
    if (norm < 1.5) return 1 * mag;
    if (norm < 3.5) return 2 * mag;
    if (norm < 7.5) return 5 * mag;
    return 10 * mag;
  }

  function _formatPos(pos) {
    if (pos >= 1e6) return (pos / 1e6).toFixed(2) + ' Mb';
    if (pos >= 1e3) return (pos / 1e3).toFixed(1) + ' kb';
    return pos.toString();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — VARIANT CALLER (simple SNP/indel from pileup)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Simple variant calling from alignment pileup:
  //   For each reference position with sufficient depth:
  //     1. Count base observations (A/T/G/C/indel)
  //     2. If alt allele frequency > threshold → call variant
  //     3. Classify: SNP, insertion, deletion
  //     4. Output in VCF-like format
  //
  // This is a simplified caller for QC purposes.
  // For production: use GATK HaplotypeCaller, FreeBayes, or DeepVariant.
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Call simple variants from alignments against reference.
   */
  function callVariants(alignments, refSeq, opts = {}) {
    const minDepth = opts.minDepth || 10;
    const minAltFreq = opts.minAltFreq || 0.25;
    const minAltCount = opts.minAltCount || 3;
    const minBaseQ = opts.minBaseQ || 20;
    const refLength = refSeq.length;

    // Build pileup
    const pileup = new Array(refLength);
    for (let i = 0; i < refLength; i++) pileup[i] = { A: 0, T: 0, G: 0, C: 0, del: 0, ins: 0, total: 0 };

    for (const aln of alignments) {
      if (aln.isSecondary || aln.isDuplicate || aln.isSupplementary) continue;
      if (aln.mapq < 10) continue;

      let refPos = aln.pos - 1;
      let queryPos = 0;

      for (const op of aln.cigarOps) {
        if (op.op === 'M' || op.op === '=' || op.op === 'X') {
          for (let k = 0; k < op.len; k++) {
            const rp = refPos + k;
            if (rp >= 0 && rp < refLength && queryPos + k < aln.seq.length) {
              // Check base quality
              const bq = aln.qual !== '*' ? aln.qual.charCodeAt(queryPos + k) - 33 : 30;
              if (bq < minBaseQ) continue;

              const base = aln.seq[queryPos + k].toUpperCase();
              if (pileup[rp][base] !== undefined) {
                pileup[rp][base]++;
                pileup[rp].total++;
              }
            }
          }
          refPos += op.len;
          queryPos += op.len;
        } else if (op.op === 'I') {
          if (refPos > 0 && refPos < refLength) pileup[refPos - 1].ins++;
          queryPos += op.len;
        } else if (op.op === 'D') {
          for (let k = 0; k < op.len; k++) {
            const rp = refPos + k;
            if (rp >= 0 && rp < refLength) {
              pileup[rp].del++;
              pileup[rp].total++;
            }
          }
          refPos += op.len;
        } else if (op.op === 'S' || op.op === 'H') {
          if (op.op === 'S') queryPos += op.len;
        } else if (op.op === 'N') {
          refPos += op.len;
        }
      }
    }

    // Call variants
    const variants = [];
    for (let i = 0; i < refLength; i++) {
      const p = pileup[i];
      if (p.total < minDepth) continue;

      const refBase = refSeq[i].toUpperCase();
      const alleles = ['A', 'T', 'G', 'C'].filter(b => b !== refBase);

      for (const alt of alleles) {
        const altCount = p[alt];
        const altFreq = altCount / p.total;
        if (altCount >= minAltCount && altFreq >= minAltFreq) {
          variants.push({
            pos: i + 1,
            ref: refBase,
            alt,
            type: 'SNP',
            depth: p.total,
            altCount,
            altFreq: parseFloat(altFreq.toFixed(4)),
            refCount: p[refBase],
          });
        }
      }

      // Deletion
      if (p.del >= minAltCount && p.del / p.total >= minAltFreq) {
        variants.push({
          pos: i + 1,
          ref: refBase,
          alt: '<DEL>',
          type: 'DEL',
          depth: p.total,
          altCount: p.del,
          altFreq: parseFloat((p.del / p.total).toFixed(4)),
        });
      }

      // Insertion
      if (p.ins >= minAltCount && p.ins / p.total >= minAltFreq) {
        variants.push({
          pos: i + 1,
          ref: refBase,
          alt: '<INS>',
          type: 'INS',
          depth: p.total,
          altCount: p.ins,
          altFreq: parseFloat((p.ins / p.total).toFixed(4)),
        });
      }
    }

    _log(`Variants: ${variants.length} called (min depth=${minDepth}, min AF=${minAltFreq})`, 'success');
    return variants;
  }

  /**
   * Export variants as VCF format string.
   */
  function exportVCF(variants, contig, refName) {
    let vcf = '##fileformat=VCFv4.2\n';
    vcf += `##source=SynBioStudio_NGSEngine\n`;
    vcf += `##contig=<ID=${contig || 'ref'},length=${_viewState.refLength}>\n`;
    vcf += '##INFO=<ID=DP,Number=1,Type=Integer,Description="Total Depth">\n';
    vcf += '##INFO=<ID=AF,Number=1,Type=Float,Description="Allele Frequency">\n';
    vcf += '##INFO=<ID=AC,Number=1,Type=Integer,Description="Allele Count">\n';
    vcf += '##INFO=<ID=TYPE,Number=1,Type=String,Description="Variant Type">\n';
    vcf += `#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n`;

    for (const v of variants) {
      const info = `DP=${v.depth};AF=${v.altFreq};AC=${v.altCount};TYPE=${v.type}`;
      vcf += `${contig || 'ref'}\t${v.pos}\t.\t${v.ref}\t${v.alt}\t.\tPASS\t${info}\n`;
    }

    return vcf;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — PANEL UI (5 tabs)
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _fastqData = null;
  let _samData = null;
  let _coverageData = null;
  let _variants = null;
  let _refSeq = '';
  let _installedTools = null;

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'ngs-panel';
    _panel.className = 'ngs-panel';
    _panel.innerHTML = `
      <div class="ngs-header">
        <span class="ngs-title">🧬 NGS — Next-Generation Sequencing</span>
        <div class="ngs-toolbar">
          <div class="ngs-tab-group">
            <button class="ngs-tab active" data-tab="import">Importar</button>
            <button class="ngs-tab" data-tab="quality">Calidad</button>
            <button class="ngs-tab" data-tab="trim">Trimming</button>
            <button class="ngs-tab" data-tab="mapping">Mapping</button>
            <button class="ngs-tab" data-tab="viewer">IGV Viewer</button>
          </div>
          <button class="ngs-close" id="ngs-close">✕</button>
        </div>
      </div>
      <div class="ngs-body">

        <!-- Import Tab -->
        <div class="ngs-tab-content active" id="ngs-tc-import">
          <div class="ngs-main">
            <div class="ngs-import-area">
              <div class="ngs-drop-zone" id="ngs-drop-zone">
                <div class="ngs-drop-icon">📂</div>
                <p class="ngs-drop-title">Arrastra archivos FASTQ / SAM / FASTA aquí</p>
                <p class="ngs-drop-sub">Formatos soportados:</p>
                <div class="ngs-format-list">
                  <div class="ngs-format"><b>FASTQ</b> — Reads con calidad (Illumina, Nanopore, PacBio) .fastq .fq</div>
                  <div class="ngs-format"><b>SAM</b> — Alignments mapeados .sam</div>
                  <div class="ngs-format"><b>FASTA</b> — Secuencia de referencia .fasta .fa .fna</div>
                </div>
                <input type="file" id="ngs-file-input" accept=".fastq,.fq,.sam,.fasta,.fa,.fna,.txt" multiple style="display:none"/>
                <button class="ngs-btn ngs-btn-primary" id="ngs-btn-browse">📁 Seleccionar archivos</button>
              </div>
              <div id="ngs-import-status" class="ngs-import-status"></div>
            </div>
            <div id="ngs-data-preview" class="ngs-data-preview"></div>
          </div>
          <div class="ngs-sidebar">
            <div class="ngs-section">
              <div class="ngs-section-head">Archivos cargados</div>
              <div id="ngs-file-info" class="ngs-info-body"><p class="ngs-muted">Ningún archivo</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Herramientas detectadas</div>
              <div id="ngs-tools-info" class="ngs-info-body"><p class="ngs-muted">Clic "Detectar" para buscar</p></div>
              <div style="padding:4px 8px"><button class="ngs-btn ngs-btn-sm" id="ngs-btn-detect-tools">🔍 Detectar</button></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Estadísticas FASTQ</div>
              <div id="ngs-fastq-stats" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
          </div>
        </div>

        <!-- Quality Tab -->
        <div class="ngs-tab-content" id="ngs-tc-quality">
          <div class="ngs-main">
            <div class="ngs-form-row">
              <label>Gráfico</label>
              <select id="ngs-qc-type" class="ngs-select">
                <option value="perbase">Per-base Quality</option>
                <option value="perdist">Quality Score Distribution</option>
                <option value="basecontent">Per-base Sequence Content</option>
                <option value="length">Read Length Distribution</option>
                <option value="adapter">Adapter Content</option>
              </select>
              <button class="ngs-btn ngs-btn-primary" id="ngs-btn-qc-plot">📊 Graficar</button>
            </div>
            <canvas id="ngs-qc-canvas" class="ngs-canvas" width="750" height="400"></canvas>
          </div>
          <div class="ngs-sidebar">
            <div class="ngs-section">
              <div class="ngs-section-head">Quality Summary</div>
              <div id="ngs-qc-summary" class="ngs-info-body"><p class="ngs-muted">Importa FASTQ primero</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Adaptadores detectados</div>
              <div id="ngs-adapter-info" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
          </div>
        </div>

        <!-- Trimming Tab -->
        <div class="ngs-tab-content" id="ngs-tc-trim">
          <div class="ngs-main">
            <div class="ngs-form-row">
              <label>Herramienta</label>
              <select id="ngs-trim-tool" class="ngs-select">
                <option value="builtin">Built-in (SynBio)</option>
                <option value="fastp">fastp (externo)</option>
                <option value="trimmomatic">Trimmomatic (externo)</option>
              </select>
              <label>Adapter</label>
              <select id="ngs-trim-adapter" class="ngs-select">
                <option value="">Auto-detect</option>
                <option value="AGATCGGAAGAG">Illumina Universal</option>
                <option value="TCGTCGGCAGCGTCAGATGTGTATAAGAGACAG">Nextera</option>
                <option value="ATCTCTCTCTTTTCCTCCTCCTCCGTTGTTGTTGTTGAGAGAGAT">PacBio SMRTbell</option>
                <option value="AATGTACTTCGTTCAGTTACGTATTGCT">Nanopore Ligation</option>
              </select>
            </div>
            <div class="ngs-form-row">
              <label>Leading Q</label>
              <input id="ngs-trim-leading" class="ngs-input ngs-input-xs" type="number" value="3" min="0"/>
              <label>Trailing Q</label>
              <input id="ngs-trim-trailing" class="ngs-input ngs-input-xs" type="number" value="3" min="0"/>
              <label>Window</label>
              <input id="ngs-trim-window" class="ngs-input ngs-input-xs" type="number" value="4" min="1"/>
              <label>Window Q</label>
              <input id="ngs-trim-windowq" class="ngs-input ngs-input-xs" type="number" value="15" min="0"/>
              <label>Min length</label>
              <input id="ngs-trim-minlen" class="ngs-input ngs-input-xs" type="number" value="36" min="1"/>
              <button class="ngs-btn ngs-btn-primary" id="ngs-btn-trim">✂️ Trim</button>
              <button class="ngs-btn" id="ngs-btn-trim-export">⬇ Exportar FASTQ</button>
            </div>
            <div id="ngs-trim-results" class="ngs-results-area"></div>
            <canvas id="ngs-trim-canvas" class="ngs-canvas" width="750" height="300"></canvas>
          </div>
          <div class="ngs-sidebar">
            <div class="ngs-section">
              <div class="ngs-section-head">Trimming Report</div>
              <div id="ngs-trim-report" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Parámetros</div>
              <div class="ngs-info-body">
                <p class="ngs-muted" style="font-size:8px">LEADING: corta bases iniciales Q&lt;N</p>
                <p class="ngs-muted" style="font-size:8px">TRAILING: corta bases finales Q&lt;N</p>
                <p class="ngs-muted" style="font-size:8px">SLIDINGWINDOW:W:Q — ventana de W bases, corta si Q̄&lt;Q</p>
                <p class="ngs-muted" style="font-size:8px">MINLEN: descarta reads &lt; N bases</p>
                <p class="ngs-muted" style="font-size:8px">Bolger et al. (2014) Bioinformatics 30:2114</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Mapping Tab -->
        <div class="ngs-tab-content" id="ngs-tc-mapping">
          <div class="ngs-main">
            <div class="ngs-form-row">
              <label>Mapper</label>
              <select id="ngs-map-tool" class="ngs-select">
                <option value="minimap2">minimap2</option>
                <option value="bwa">BWA-MEM</option>
                <option value="builtin">Built-in (NW align)</option>
              </select>
              <label>Preset</label>
              <select id="ngs-map-preset" class="ngs-select">
                <option value="sr">Short reads (Illumina)</option>
                <option value="map-ont">Nanopore</option>
                <option value="map-hifi">PacBio HiFi</option>
                <option value="map-pb">PacBio CLR</option>
              </select>
              <label>Threads</label>
              <input id="ngs-map-threads" class="ngs-input ngs-input-xs" type="number" value="4" min="1" max="32"/>
            </div>
            <div class="ngs-form-row">
              <label>Referencia</label>
              <input id="ngs-map-ref" class="ngs-input" placeholder="Seleccionar FASTA de referencia…" readonly/>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-map-ref">📁</button>
              <label>Reads</label>
              <input id="ngs-map-reads" class="ngs-input" placeholder="Seleccionar FASTQ…" readonly/>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-map-reads">📁</button>
              <button class="ngs-btn ngs-btn-primary" id="ngs-btn-map-run">🗺️ Mapear</button>
            </div>
            <div class="ngs-form-row">
              <label>o importar SAM existente:</label>
              <button class="ngs-btn" id="ngs-btn-import-sam">📄 Importar SAM</button>
            </div>
            <div id="ngs-map-results" class="ngs-results-area"></div>
          </div>
          <div class="ngs-sidebar">
            <div class="ngs-section">
              <div class="ngs-section-head">Mapping Stats</div>
              <div id="ngs-map-stats" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Coverage</div>
              <div id="ngs-cov-stats" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Referencia</div>
              <div class="ngs-info-body">
                <p class="ngs-muted" style="font-size:8px">BWA-MEM: Li (2013) arXiv:1303.3997</p>
                <p class="ngs-muted" style="font-size:8px">minimap2: Li (2018) Bioinformatics 34:3094</p>
                <p class="ngs-muted" style="font-size:8px">SAM/BAM: Li et al. (2009) Bioinformatics 25:2078</p>
              </div>
            </div>
          </div>
        </div>

        <!-- IGV Viewer Tab -->
        <div class="ngs-tab-content" id="ngs-tc-viewer">
          <div class="ngs-main">
            <div class="ngs-form-row">
              <label>Contig</label>
              <select id="ngs-igv-contig" class="ngs-select"></select>
              <label>Posición</label>
              <input id="ngs-igv-pos" class="ngs-input ngs-input-sm" placeholder="1-1000" spellcheck="false"/>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-igv-go">Ir</button>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-igv-zin">🔍+</button>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-igv-zout">🔍−</button>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-igv-left">◀</button>
              <button class="ngs-btn ngs-btn-sm" id="ngs-btn-igv-right">▶</button>
              <button class="ngs-btn" id="ngs-btn-igv-variants">🔬 Call Variants</button>
              <button class="ngs-btn" id="ngs-btn-igv-export-vcf">⬇ VCF</button>
            </div>
            <canvas id="ngs-igv-canvas" class="ngs-canvas ngs-igv-canvas" width="900" height="500"></canvas>
            <div id="ngs-variant-table" class="ngs-table-container"></div>
          </div>
          <div class="ngs-sidebar">
            <div class="ngs-section">
              <div class="ngs-section-head">Vista</div>
              <div id="ngs-igv-info" class="ngs-info-body"><p class="ngs-muted">Mapea o importa SAM + referencia</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Variantes</div>
              <div id="ngs-variant-info" class="ngs-info-body"><p class="ngs-muted">—</p></div>
            </div>
            <div class="ngs-section">
              <div class="ngs-section-head">Features</div>
              <div id="ngs-features-list" class="ngs-info-body">
                <p class="ngs-muted" style="font-size:9px">Añade features con el formato:<br/>nombre:start-end:tipo</p>
                <input id="ngs-feature-input" class="ngs-input" placeholder="GFP:100-850:gene" spellcheck="false"/>
                <button class="ngs-btn ngs-btn-sm" id="ngs-btn-add-feature" style="margin-top:3px">+ Añadir</button>
              </div>
            </div>
          </div>
        </div>

      </div>
      <div class="ngs-statusbar">
        <span id="ngs-status">NGS Engine — Importa archivos FASTQ / SAM para comenzar</span>
      </div>
    `;

    const mainArea = document.querySelector('.main-content') ||
                     document.querySelector('.editor-area') ||
                     document.body;
    mainArea.appendChild(_panel);

    _bindEvents();
  }

  function _bindEvents() {
    // Close
    _panel.querySelector('#ngs-close').addEventListener('click', hide);

    // Tabs
    _panel.querySelectorAll('.ngs-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.ngs-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.ngs-tab-content').forEach(c => c.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#ngs-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // File import
    const dropZone = _panel.querySelector('#ngs-drop-zone');
    const fileInput = _panel.querySelector('#ngs-file-input');

    _panel.querySelector('#ngs-btn-browse').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => { if (e.target.files.length > 0) _importFiles(e.target.files); });

    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('ngs-drag-over'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('ngs-drag-over'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('ngs-drag-over');
      if (e.dataTransfer.files.length > 0) _importFiles(e.dataTransfer.files);
    });

    // Detect tools
    _panel.querySelector('#ngs-btn-detect-tools').addEventListener('click', _detectTools);

    // QC
    _panel.querySelector('#ngs-btn-qc-plot').addEventListener('click', _plotQC);

    // Trim
    _panel.querySelector('#ngs-btn-trim').addEventListener('click', _runTrim);
    _panel.querySelector('#ngs-btn-trim-export').addEventListener('click', _exportTrimmed);

    // Mapping
    _panel.querySelector('#ngs-btn-map-run').addEventListener('click', _runMapping);
    _panel.querySelector('#ngs-btn-import-sam').addEventListener('click', _importSAMDialog);
    _panel.querySelector('#ngs-btn-map-ref').addEventListener('click', () => _fileDialog('.fasta,.fa,.fna', 'ngs-map-ref'));
    _panel.querySelector('#ngs-btn-map-reads').addEventListener('click', () => _fileDialog('.fastq,.fq', 'ngs-map-reads'));

    // IGV Viewer
    _panel.querySelector('#ngs-btn-igv-go').addEventListener('click', _igvGo);
    _panel.querySelector('#ngs-btn-igv-zin').addEventListener('click', () => _igvZoom(0.5));
    _panel.querySelector('#ngs-btn-igv-zout').addEventListener('click', () => _igvZoom(2));
    _panel.querySelector('#ngs-btn-igv-left').addEventListener('click', () => _igvPan(-0.3));
    _panel.querySelector('#ngs-btn-igv-right').addEventListener('click', () => _igvPan(0.3));
    _panel.querySelector('#ngs-btn-igv-variants').addEventListener('click', _callVariants);
    _panel.querySelector('#ngs-btn-igv-export-vcf').addEventListener('click', _exportVCF);
    _panel.querySelector('#ngs-btn-add-feature').addEventListener('click', _addFeature);

    // Canvas mouse interaction for IGV
    const igvCanvas = _panel.querySelector('#ngs-igv-canvas');
    igvCanvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      _igvZoom(e.deltaY > 0 ? 1.3 : 0.7);
    });
    igvCanvas.addEventListener('click', (e) => {
      const rect = igvCanvas.getBoundingClientRect();
      const frac = (e.clientX - rect.left) / rect.width;
      const viewLen = _viewState.end - _viewState.start + 1;
      const center = Math.floor(_viewState.start + frac * viewLen);
      _viewState.start = Math.max(1, center - Math.floor(viewLen / 2));
      _viewState.end = _viewState.start + viewLen - 1;
      _refreshIGV();
    });
  }

  // ── File Import ─────────────────────────────────────────────

  async function _importFiles(fileList) {
    const infoEl = _panel.querySelector('#ngs-file-info');
    let infoHtml = '';

    for (const file of fileList) {
      _setStatus(`Importando: ${file.name}…`);
      try {
        const text = await file.text();
        const ext = file.name.split('.').pop().toLowerCase();

        if (ext === 'fastq' || ext === 'fq') {
          _fastqData = parseFASTQ(text);
          infoHtml += `<div class="ngs-info-row"><span>FASTQ</span><b>${file.name} (${(file.size/1024/1024).toFixed(1)} MB)</b></div>`;
          _updateFastqStats();
        } else if (ext === 'sam') {
          _samData = parseSAM(text);
          infoHtml += `<div class="ngs-info-row"><span>SAM</span><b>${file.name} (${_samData.alignments.length} alns)</b></div>`;
          _updateMappingStats();
          _setupIGVContigs();
        } else if (ext === 'fasta' || ext === 'fa' || ext === 'fna') {
          _refSeq = _parseFASTA(text);
          _viewState.refLength = _refSeq.length;
          _viewState.refSeq = _refSeq;
          infoHtml += `<div class="ngs-info-row"><span>FASTA ref</span><b>${file.name} (${_refSeq.length.toLocaleString()} bp)</b></div>`;
        } else {
          // Try to auto-detect
          if (text.startsWith('@') && text.includes('+\n')) {
            _fastqData = parseFASTQ(text);
            infoHtml += `<div class="ngs-info-row"><span>FASTQ</span><b>${file.name}</b></div>`;
            _updateFastqStats();
          } else if (text.startsWith('@HD') || text.startsWith('@SQ') || /^\S+\t\d+\t\S+\t\d+/.test(text)) {
            _samData = parseSAM(text);
            infoHtml += `<div class="ngs-info-row"><span>SAM</span><b>${file.name}</b></div>`;
            _updateMappingStats();
            _setupIGVContigs();
          } else if (text.startsWith('>')) {
            _refSeq = _parseFASTA(text);
            _viewState.refLength = _refSeq.length;
            _viewState.refSeq = _refSeq;
            infoHtml += `<div class="ngs-info-row"><span>FASTA</span><b>${file.name} (${_refSeq.length.toLocaleString()} bp)</b></div>`;
          }
        }

        _setStatus(`Importado: ${file.name} ✓`);
      } catch (e) {
        _setStatus(`Error: ${file.name} — ${e.message}`);
        _log(`Import error (${file.name}): ${e.message}`, 'error');
      }
    }

    infoEl.innerHTML = infoHtml || '<p class="ngs-muted">Ningún archivo</p>';

    // Auto-calculate coverage if we have SAM + reference
    if (_samData && _refSeq) _calculateAndShowCoverage();
  }

  function _parseFASTA(text) {
    const lines = text.split(/\r?\n/);
    let seq = '';
    for (const line of lines) {
      if (line.startsWith('>')) continue;
      seq += line.trim();
    }
    return seq;
  }

  function _updateFastqStats() {
    if (!_fastqData) return;
    const s = _fastqData.stats;
    const el = _panel.querySelector('#ngs-fastq-stats');
    el.innerHTML = `
      <div class="ngs-info-row"><span>Reads</span><b>${s.totalReads.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Bases</span><b>${s.totalBases.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Long. media</span><b>${s.meanReadLength.toFixed(0)} bp</b></div>
      <div class="ngs-info-row"><span>Rango</span><b>${s.shortestRead}–${s.longestRead} bp</b></div>
      <div class="ngs-info-row"><span>Q̄ media</span><b>${s.meanQuality.toFixed(1)}</b></div>
      <div class="ngs-info-row"><span>%Q≥20</span><b style="color:${s.q20Pct>80?'#3fb950':'#f85149'}">${s.q20Pct.toFixed(1)}%</b></div>
      <div class="ngs-info-row"><span>%Q≥30</span><b style="color:${s.q30Pct>70?'#3fb950':'#f85149'}">${s.q30Pct.toFixed(1)}%</b></div>
      <div class="ngs-info-row"><span>GC%</span><b>${s.gcContent.toFixed(1)}%</b></div>
      <div class="ngs-info-row"><span>N%</span><b>${s.nContent.toFixed(2)}%</b></div>
      <div class="ngs-info-row"><span>Encoding</span><b>${s.encoding}</b></div>
    `;
  }

  // ── Tool detection ───────────────────────────────────────────

  async function _detectTools() {
    _setStatus('Detectando herramientas NGS instaladas…');
    try {
      _installedTools = await detectInstalledTools();
    } catch {
      _installedTools = {};
    }

    const el = _panel.querySelector('#ngs-tools-info');
    const tools = ['fastp', 'trimmomatic', 'bwa', 'minimap2', 'samtools'];
    let html = '';
    for (const t of tools) {
      const info = _installedTools[t];
      if (info?.installed) {
        html += `<div class="ngs-info-row"><span>${t}</span><b style="color:#3fb950">✓ v${info.version}</b></div>`;
      } else {
        html += `<div class="ngs-info-row"><span>${t}</span><b style="color:#484f58">no encontrado</b></div>`;
      }
    }
    el.innerHTML = html;
    _setStatus('Detección de herramientas completada ✓');
  }

  // ── Quality Plots ─────────────────────────────────────────

  function _plotQC() {
    if (!_fastqData) { _setStatus('Importa FASTQ primero'); return; }

    const type = _panel.querySelector('#ngs-qc-type').value;
    const canvas = _panel.querySelector('#ngs-qc-canvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 30, right: 20, bottom: 40, left: 50 };

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const s = _fastqData.stats;

    if (type === 'perbase') {
      _plotPerBaseQuality(ctx, W, H, pad, s.perBaseQuality);
    } else if (type === 'perdist') {
      _plotQualityDistribution(ctx, W, H, pad, s.qualDist);
    } else if (type === 'basecontent') {
      _plotBaseContent(ctx, W, H, pad);
    } else if (type === 'length') {
      _plotLengthDistribution(ctx, W, H, pad, s.lengthDist);
    } else if (type === 'adapter') {
      _plotAdapterContent(ctx, W, H, pad);
    }

    // Summary sidebar
    const summaryEl = _panel.querySelector('#ngs-qc-summary');
    const qStatus = s.meanQuality >= 28 ? '🟢 Excelente' : s.meanQuality >= 20 ? '🟡 Aceptable' : '🔴 Baja calidad';
    summaryEl.innerHTML = `
      <div class="ngs-info-row"><span>Estado</span><b>${qStatus}</b></div>
      <div class="ngs-info-row"><span>Q̄</span><b>${s.meanQuality.toFixed(1)}</b></div>
      <div class="ngs-info-row"><span>%Q≥30</span><b>${s.q30Pct.toFixed(1)}%</b></div>
      <div class="ngs-info-row"><span>GC%</span><b>${s.gcContent.toFixed(1)}%</b></div>
    `;

    _setStatus(`QC plot: ${type} ✓`);
  }

  function _plotPerBaseQuality(ctx, W, H, pad, pbq) {
    if (!pbq || pbq.length === 0) return;
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const maxQ = 42;

    // Background zones (like FastQC)
    ctx.fillStyle = 'rgba(248, 81, 73, 0.1)'; // red zone Q<20
    ctx.fillRect(pad.left, pad.top, plotW, plotH * (1 - 20 / maxQ));
    ctx.fillStyle = 'rgba(210, 153, 34, 0.1)'; // yellow zone Q20-28
    ctx.fillRect(pad.left, pad.top + plotH * (1 - 28 / maxQ), plotW, plotH * 8 / maxQ);
    ctx.fillStyle = 'rgba(63, 185, 80, 0.1)'; // green zone Q>28
    ctx.fillRect(pad.left, pad.top + plotH * (1 - maxQ / maxQ), plotW, plotH * (maxQ - 28) / maxQ);

    const barW = Math.max(1, plotW / pbq.length - 0.5);
    for (let i = 0; i < pbq.length; i++) {
      const x = pad.left + (i / pbq.length) * plotW;
      const q = pbq[i].meanQ;
      const y = pad.top + plotH - (q / maxQ) * plotH;
      const color = q >= 28 ? '#3fb950' : q >= 20 ? '#d29922' : '#f85149';
      ctx.fillStyle = color;
      ctx.fillRect(x, y, barW, pad.top + plotH - y);
    }

    // Threshold lines
    ctx.strokeStyle = '#f8514980'; ctx.lineWidth = 0.5;
    const y20 = pad.top + plotH - (20 / maxQ) * plotH;
    ctx.beginPath(); ctx.moveTo(pad.left, y20); ctx.lineTo(W - pad.right, y20); ctx.stroke();
    ctx.strokeStyle = '#3fb95080';
    const y28 = pad.top + plotH - (28 / maxQ) * plotH;
    ctx.beginPath(); ctx.moveTo(pad.left, y28); ctx.lineTo(W - pad.right, y28); ctx.stroke();

    // Labels
    ctx.fillStyle = '#6e7681'; ctx.font = '8px "Segoe UI", sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('Q20', pad.left - 3, y20 + 3);
    ctx.fillText('Q28', pad.left - 3, y28 + 3);

    _drawAxes(ctx, W, H, pad, 'Posición en read (bp)', 'Quality Score (Phred)', 'Per-base Sequence Quality');
  }

  function _plotQualityDistribution(ctx, W, H, pad, qualDist) {
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const maxCount = Math.max(...qualDist.filter((_, i) => i <= 42));

    for (let q = 0; q <= 42; q++) {
      const x = pad.left + (q / 42) * plotW;
      const barH = (qualDist[q] / maxCount) * plotH;
      const color = q >= 28 ? '#3fb950' : q >= 20 ? '#d29922' : '#f85149';
      ctx.fillStyle = color;
      ctx.fillRect(x, pad.top + plotH - barH, plotW / 43, barH);
    }

    _drawAxes(ctx, W, H, pad, 'Quality Score (Phred)', 'Frecuencia', 'Per Sequence Quality Score Distribution');
  }

  function _plotBaseContent(ctx, W, H, pad) {
    if (!_fastqData) return;
    const content = perBaseContent(_fastqData.reads);
    if (content.length === 0) return;

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const baseColors = { A: '#3fb950', T: '#f85149', G: '#d29922', C: '#58a6ff' };

    for (const base of ['A', 'T', 'G', 'C']) {
      ctx.strokeStyle = baseColors[base];
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < content.length; i++) {
        const x = pad.left + (i / content.length) * plotW;
        const y = pad.top + plotH - (content[i][base] / 50) * plotH;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Legend
    let lx = pad.left + 10;
    ctx.font = '9px "Segoe UI", sans-serif';
    for (const [base, color] of Object.entries(baseColors)) {
      ctx.fillStyle = color;
      ctx.fillRect(lx, pad.top + 5, 12, 2);
      ctx.fillText(base, lx + 16, pad.top + 9);
      lx += 35;
    }

    _drawAxes(ctx, W, H, pad, 'Posición en read (bp)', '% Base', 'Per-base Sequence Content');
  }

  function _plotLengthDistribution(ctx, W, H, pad, lengthDist) {
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const lengths = Object.keys(lengthDist).map(Number).sort((a, b) => a - b);
    if (lengths.length === 0) return;

    const minLen = lengths[0];
    const maxLen = lengths[lengths.length - 1];
    const maxCount = Math.max(...Object.values(lengthDist));
    const range = maxLen - minLen || 1;

    ctx.fillStyle = '#58a6ff';
    for (const [len, count] of Object.entries(lengthDist)) {
      const x = pad.left + ((parseInt(len) - minLen) / range) * plotW;
      const barH = (count / maxCount) * plotH;
      ctx.fillRect(x, pad.top + plotH - barH, Math.max(1, plotW / lengths.length), barH);
    }

    _drawAxes(ctx, W, H, pad, 'Longitud del read (bp)', 'Frecuencia', 'Read Length Distribution');
  }

  function _plotAdapterContent(ctx, W, H, pad) {
    if (!_fastqData || _fastqData.reads.length === 0) return;

    const adapters = detectAdapters(_fastqData.reads);
    const adapterEl = _panel.querySelector('#ngs-adapter-info');
    let adHtml = '';

    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    const colors = ['#58a6ff', '#3fb950', '#f0883e', '#bc8cff', '#f85149', '#d29922'];
    let ci = 0;

    for (const [name, data] of Object.entries(adapters)) {
      const color = colors[ci % colors.length];
      adHtml += `<div class="ngs-info-row"><span style="color:${color}">■</span><b>${name}: ${data.pct.toFixed(1)}%</b></div>`;

      // Plot position distribution
      if (data.positions.length > 0) {
        const maxPos = Math.max(...data.positions);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < data.positions.length; i++) {
          const x = pad.left + (i / Math.max(data.positions.length, 1)) * plotW;
          const y = pad.top + plotH - (maxPos > 0 ? (data.positions[i] / maxPos) * plotH : 0);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ci++;
    }

    if (Object.keys(adapters).length === 0) {
      adHtml = '<p class="ngs-muted">No se detectaron adaptadores ✓</p>';
    }

    adapterEl.innerHTML = adHtml;
    _drawAxes(ctx, W, H, pad, 'Posición en read (bp)', 'Conteo de adaptador', 'Adapter Content');
  }

  function _drawAxes(ctx, W, H, pad, xLabel, yLabel, title) {
    // Axes lines
    ctx.strokeStyle = '#484f58';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.left, pad.top);
    ctx.lineTo(pad.left, H - pad.bottom);
    ctx.lineTo(W - pad.right, H - pad.bottom);
    ctx.stroke();

    // Title
    ctx.fillStyle = '#e6edf3';
    ctx.font = 'bold 11px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, W / 2, 14);

    // Axis labels
    ctx.fillStyle = '#8b949e';
    ctx.font = '9px "Segoe UI", sans-serif';
    ctx.fillText(xLabel, W / 2, H - 4);

    ctx.save();
    ctx.translate(12, pad.top + (H - pad.top - pad.bottom) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }

  // ── Trimming ──────────────────────────────────────────────

  let _trimmedData = null;

  function _runTrim() {
    if (!_fastqData || _fastqData.reads.length === 0) {
      _setStatus('Importa FASTQ primero');
      return;
    }

    const tool = _panel.querySelector('#ngs-trim-tool').value;
    const adapterVal = _panel.querySelector('#ngs-trim-adapter').value;

    if (tool === 'builtin') {
      _setStatus('Ejecutando trimming (built-in)…');

      const result = trimReads(_fastqData.reads, {
        leading: parseInt(_panel.querySelector('#ngs-trim-leading').value) || 3,
        trailing: parseInt(_panel.querySelector('#ngs-trim-trailing').value) || 3,
        windowSize: parseInt(_panel.querySelector('#ngs-trim-window').value) || 4,
        windowQuality: parseInt(_panel.querySelector('#ngs-trim-windowq').value) || 15,
        minLen: parseInt(_panel.querySelector('#ngs-trim-minlen').value) || 36,
        adapter: adapterVal,
      });

      _trimmedData = result;
      _showTrimReport(result.report);

      // Plot before/after quality comparison
      const trimmedStats = parseFASTQ(writeFASTQ(result.reads, _fastqData.encoding), { encoding: _fastqData.encoding });
      _plotTrimComparison(trimmedStats.stats);

      _setStatus(`Trimming: ${result.reads.length} reads retenidos ✓`);
    } else {
      _setStatus(`Para usar ${tool}, configura las rutas de archivo y usa el mapper externo`);
    }
  }

  function _showTrimReport(report) {
    const el = _panel.querySelector('#ngs-trim-report');
    el.innerHTML = `
      <div class="ngs-info-row"><span>Input reads</span><b>${report.inputReads.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Output reads</span><b>${report.outputReads.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Descartados</span><b style="color:${report.dropRate > 20 ? '#f85149' : '#8b949e'}">${report.dropped.toLocaleString()} (${report.dropRate.toFixed(1)}%)</b></div>
      <div class="ngs-info-row"><span>Adapter clip</span><b>${report.adapterClipped.toLocaleString()} (${report.adapterClipRate.toFixed(1)}%)</b></div>
      <div class="ngs-info-row"><span>Bases input</span><b>${report.totalBasesBefore.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Bases output</span><b>${report.totalBasesAfter.toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Retención</span><b style="color:#3fb950">${report.baseRetentionPct.toFixed(1)}%</b></div>
    `;

    const resultsEl = _panel.querySelector('#ngs-trim-results');
    resultsEl.innerHTML = `
      <div style="display:flex;gap:8px;padding:4px">
        <div class="ngs-metric-card">
          <div class="ngs-metric-val">${report.outputReads.toLocaleString()}</div>
          <div class="ngs-metric-lbl">Reads retenidos</div>
        </div>
        <div class="ngs-metric-card">
          <div class="ngs-metric-val" style="color:${report.dropRate>20?'#f85149':'#d29922'}">${report.dropRate.toFixed(1)}%</div>
          <div class="ngs-metric-lbl">Descartados</div>
        </div>
        <div class="ngs-metric-card">
          <div class="ngs-metric-val" style="color:#3fb950">${report.baseRetentionPct.toFixed(1)}%</div>
          <div class="ngs-metric-lbl">Base retention</div>
        </div>
      </div>
    `;
  }

  function _plotTrimComparison(afterStats) {
    const canvas = _panel.querySelector('#ngs-trim-canvas');
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    const pad = { top: 25, right: 20, bottom: 35, left: 50 };

    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, W, H);

    const beforePBQ = _fastqData.stats.perBaseQuality;
    const afterPBQ = afterStats.perBaseQuality;
    const maxLen = Math.max(beforePBQ.length, afterPBQ.length);
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;
    const maxQ = 42;

    // Before (red-ish)
    ctx.strokeStyle = '#f8514980';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < beforePBQ.length; i++) {
      const x = pad.left + (i / maxLen) * plotW;
      const y = pad.top + plotH - (beforePBQ[i].meanQ / maxQ) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // After (green)
    ctx.strokeStyle = '#3fb950';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < afterPBQ.length; i++) {
      const x = pad.left + (i / maxLen) * plotW;
      const y = pad.top + plotH - (afterPBQ[i].meanQ / maxQ) * plotH;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Legend
    ctx.fillStyle = '#f85149'; ctx.fillRect(pad.left + 10, pad.top + 5, 15, 2);
    ctx.fillStyle = '#8b949e'; ctx.font = '9px "Segoe UI", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('Antes', pad.left + 30, pad.top + 9);
    ctx.fillStyle = '#3fb950'; ctx.fillRect(pad.left + 80, pad.top + 5, 15, 2);
    ctx.fillStyle = '#8b949e';
    ctx.fillText('Después', pad.left + 100, pad.top + 9);

    _drawAxes(ctx, W, H, pad, 'Posición en read (bp)', 'Quality (Phred)', 'Comparación de calidad: Antes vs Después del Trim');
  }

  function _exportTrimmed() {
    if (!_trimmedData) { _setStatus('Ejecuta trimming primero'); return; }
    const text = writeFASTQ(_trimmedData.reads, _fastqData.encoding);
    _downloadFile(text, 'trimmed_reads.fastq', 'text/plain');
  }

  // ── Mapping ───────────────────────────────────────────────

  async function _runMapping() {
    const tool = _panel.querySelector('#ngs-map-tool').value;

    if (tool === 'builtin') {
      _setStatus('Built-in mapping: importa SAM generado externamente, o usa minimap2/bwa');
      return;
    }

    const refPath = _panel.querySelector('#ngs-map-ref').value;
    const readsPath = _panel.querySelector('#ngs-map-reads').value;

    if (!refPath || !readsPath) {
      _setStatus('Selecciona archivos de referencia y reads');
      return;
    }

    const preset = _panel.querySelector('#ngs-map-preset').value;
    const threads = parseInt(_panel.querySelector('#ngs-map-threads').value) || 4;

    // Output prefix: same directory as reads
    const path = _requireNode('path');
    const outputPrefix = path.join(path.dirname(readsPath), 'synbio_ngs_output');

    _setStatus(`Mapeando con ${tool}…`);

    try {
      const result = await callExternalMapper(refPath, readsPath, outputPrefix, { tool, preset, threads });

      // Parse SAM into our structure
      const fs = _requireNode('fs');
      if (result.samPath && fs.existsSync(result.samPath)) {
        const samText = fs.readFileSync(result.samPath, 'utf8');
        _samData = parseSAM(samText);
      }

      // Load depth data
      if (result.depthData) {
        _coverageData = null; // will recalculate
        const contigName = Object.keys(result.depthData)[0];
        if (contigName && result.depthData[contigName]) {
          const depthArr = result.depthData[contigName];
          const maxPos = depthArr[depthArr.length - 1]?.pos || 0;
          const depth = new Uint32Array(maxPos);
          for (const d of depthArr) depth[d.pos - 1] = d.depth;
          _coverageData = {
            depth,
            stats: { refLength: maxPos, meanDepth: 0, medianDepth: 0, maxDepth: 0, breadthPct: 0, breadth: {} },
            binned: [],
          };
        }
      }

      _updateMappingStats(result.stats);
      _setupIGVContigs();

      const resultsEl = _panel.querySelector('#ngs-map-results');
      resultsEl.innerHTML = `
        <div style="color:#3fb950;padding:8px;font-size:11px">
          ✓ Mapping completado: ${result.bamPath || 'OK'}<br/>
          ${result.flagstat ? `<pre style="color:#8b949e;font-size:9px;margin-top:4px">${result.flagstat}</pre>` : ''}
        </div>
      `;

      _setStatus(`Mapping con ${tool} completado ✓`);
    } catch (e) {
      _setStatus(`Error: ${e.message}`);
      _log(`Mapping error: ${e.message}`, 'error');
      _panel.querySelector('#ngs-map-results').innerHTML = `<div style="color:#f85149;padding:8px;font-size:11px">Error: ${e.message}</div>`;
    }
  }

  function _importSAMDialog() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.sam';
    input.addEventListener('change', async (e) => {
      if (e.target.files.length > 0) {
        const text = await e.target.files[0].text();
        _samData = parseSAM(text);
        _updateMappingStats();
        _setupIGVContigs();
        if (_refSeq) _calculateAndShowCoverage();
        _setStatus(`SAM importado: ${_samData.alignments.length} alignments ✓`);
      }
    });
    input.click();
  }

  function _fileDialog(accept, targetInputId) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', (e) => {
      if (e.target.files.length > 0) {
        const f = e.target.files[0];
        const el = _panel.querySelector(`#${targetInputId}`);
        // In Electron, file.path gives the full path
        el.value = f.path || f.name;
      }
    });
    input.click();
  }

  function _updateMappingStats(externalStats) {
    const el = _panel.querySelector('#ngs-map-stats');
    const stats = externalStats || (_samData ? _samData.stats : null);
    if (!stats) { el.innerHTML = '<p class="ngs-muted">—</p>'; return; }

    el.innerHTML = `
      <div class="ngs-info-row"><span>Total reads</span><b>${(stats.total || stats.totalReads || 0).toLocaleString()}</b></div>
      <div class="ngs-info-row"><span>Mapped</span><b style="color:#3fb950">${(stats.mapped || 0).toLocaleString()} (${(stats.mappedPct || 0).toFixed(1)}%)</b></div>
      <div class="ngs-info-row"><span>Unmapped</span><b>${(stats.unmapped || 0).toLocaleString()}</b></div>
      ${stats.properlyPaired ? `<div class="ngs-info-row"><span>Properly paired</span><b>${stats.properlyPaired.toLocaleString()}</b></div>` : ''}
      ${stats.duplicates ? `<div class="ngs-info-row"><span>Duplicates</span><b>${stats.duplicates.toLocaleString()}</b></div>` : ''}
    `;
  }

  function _calculateAndShowCoverage() {
    if (!_samData || !_refSeq) return;

    const contig = _samData.header.SQ.length > 0 ? _samData.header.SQ[0].name : null;
    _coverageData = calculateCoverage(_samData.alignments, _refSeq.length, contig);

    const el = _panel.querySelector('#ngs-cov-stats');
    const s = _coverageData.stats;
    el.innerHTML = `
      <div class="ngs-info-row"><span>Ref length</span><b>${s.refLength.toLocaleString()} bp</b></div>
      <div class="ngs-info-row"><span>Breadth</span><b>${s.breadthPct.toFixed(1)}%</b></div>
      <div class="ngs-info-row"><span>Mean depth</span><b>${s.meanDepth.toFixed(1)}×</b></div>
      <div class="ngs-info-row"><span>Median depth</span><b>${s.medianDepth}×</b></div>
      <div class="ngs-info-row"><span>Max depth</span><b>${s.maxDepth}×</b></div>
      <div class="ngs-info-row"><span>CV</span><b>${s.cv.toFixed(1)}%</b></div>
      ${Object.entries(s.breadth).map(([k, v]) => `<div class="ngs-info-row"><span>≥${k}</span><b>${v.toFixed(1)}%</b></div>`).join('')}
    `;
  }

  function _setupIGVContigs() {
    const sel = _panel.querySelector('#ngs-igv-contig');
    sel.innerHTML = '';
    if (_samData && _samData.header.SQ.length > 0) {
      for (const sq of _samData.header.SQ) {
        const opt = document.createElement('option');
        opt.value = sq.name;
        opt.textContent = `${sq.name} (${sq.length.toLocaleString()} bp)`;
        sel.appendChild(opt);
      }
      _viewState.contig = _samData.header.SQ[0].name;
      _viewState.refLength = _samData.header.SQ[0].length;
      _viewState.end = Math.min(1000, _viewState.refLength);
    } else {
      const opt = document.createElement('option');
      opt.value = 'ref';
      opt.textContent = _refSeq ? `ref (${_refSeq.length.toLocaleString()} bp)` : 'ref';
      sel.appendChild(opt);
      _viewState.contig = 'ref';
      if (_refSeq) {
        _viewState.refLength = _refSeq.length;
        _viewState.end = Math.min(1000, _refSeq.length);
      }
    }
  }

  // ── IGV Viewer ────────────────────────────────────────────

  function _igvGo() {
    const posInput = _panel.querySelector('#ngs-igv-pos').value.trim();
    const match = posInput.match(/^(\d+)\s*[-–]\s*(\d+)$/);
    if (match) {
      _viewState.start = Math.max(1, parseInt(match[1]));
      _viewState.end = Math.min(parseInt(match[2]), _viewState.refLength || 999999);
    } else {
      const center = parseInt(posInput) || 500;
      const halfView = Math.floor((_viewState.end - _viewState.start) / 2);
      _viewState.start = Math.max(1, center - halfView);
      _viewState.end = _viewState.start + halfView * 2;
    }
    _viewState.contig = _panel.querySelector('#ngs-igv-contig').value;
    _refreshIGV();
  }

  function _igvZoom(factor) {
    const center = (_viewState.start + _viewState.end) / 2;
    const halfView = ((_viewState.end - _viewState.start) / 2) * factor;
    _viewState.start = Math.max(1, Math.floor(center - halfView));
    _viewState.end = Math.min(_viewState.refLength || 999999, Math.ceil(center + halfView));
    if (_viewState.end - _viewState.start < 20) _viewState.end = _viewState.start + 20;
    _refreshIGV();
  }

  function _igvPan(fraction) {
    const viewLen = _viewState.end - _viewState.start;
    const shift = Math.floor(viewLen * fraction);
    _viewState.start = Math.max(1, _viewState.start + shift);
    _viewState.end = _viewState.start + viewLen;
    if (_viewState.end > (_viewState.refLength || 999999)) {
      _viewState.end = _viewState.refLength || 999999;
      _viewState.start = Math.max(1, _viewState.end - viewLen);
    }
    _refreshIGV();
  }

  function _refreshIGV() {
    const canvas = _panel.querySelector('#ngs-igv-canvas');
    renderIGVCoverage(canvas, _coverageData, _samData?.alignments, {
      start: _viewState.start,
      end: _viewState.end,
      contig: _viewState.contig,
      refSeq: _refSeq,
      features: _viewState.features,
    });

    _panel.querySelector('#ngs-igv-pos').value = `${_viewState.start}-${_viewState.end}`;

    const infoEl = _panel.querySelector('#ngs-igv-info');
    const viewLen = _viewState.end - _viewState.start + 1;
    infoEl.innerHTML = `
      <div class="ngs-info-row"><span>Región</span><b>${_viewState.contig}:${_viewState.start}-${_viewState.end}</b></div>
      <div class="ngs-info-row"><span>Ventana</span><b>${viewLen.toLocaleString()} bp</b></div>
      <div class="ngs-info-row"><span>Zoom</span><b>${(_viewState.refLength / viewLen).toFixed(1)}×</b></div>
    `;
  }

  function _callVariants() {
    if (!_samData || !_refSeq) {
      _setStatus('Necesitas SAM + referencia FASTA para llamar variantes');
      return;
    }

    _setStatus('Calling variants…');
    _variants = callVariants(_samData.alignments, _refSeq);

    const el = _panel.querySelector('#ngs-variant-info');
    const snps = _variants.filter(v => v.type === 'SNP').length;
    const ins = _variants.filter(v => v.type === 'INS').length;
    const del = _variants.filter(v => v.type === 'DEL').length;

    el.innerHTML = `
      <div class="ngs-info-row"><span>Total</span><b>${_variants.length}</b></div>
      <div class="ngs-info-row"><span>SNPs</span><b>${snps}</b></div>
      <div class="ngs-info-row"><span>Insertions</span><b>${ins}</b></div>
      <div class="ngs-info-row"><span>Deletions</span><b>${del}</b></div>
    `;

    // Show table
    const tableEl = _panel.querySelector('#ngs-variant-table');
    let html = '<table class="ngs-data-table"><thead><tr><th>Pos</th><th>Ref</th><th>Alt</th><th>Type</th><th>Depth</th><th>Alt Count</th><th>AF</th></tr></thead><tbody>';
    for (const v of _variants.slice(0, 200)) {
      const afColor = v.altFreq > 0.5 ? '#f85149' : v.altFreq > 0.25 ? '#d29922' : '#8b949e';
      html += `<tr><td>${v.pos}</td><td>${v.ref}</td><td>${v.alt}</td><td>${v.type}</td><td>${v.depth}</td><td>${v.altCount}</td><td style="color:${afColor}">${(v.altFreq * 100).toFixed(1)}%</td></tr>`;
    }
    html += '</tbody></table>';
    if (_variants.length > 200) html += `<p class="ngs-muted">Mostrando 200 de ${_variants.length}</p>`;
    tableEl.innerHTML = html;

    _setStatus(`Variants: ${_variants.length} llamadas (${snps} SNPs, ${ins} INS, ${del} DEL) ✓`);
  }

  function _exportVCF() {
    if (!_variants || _variants.length === 0) { _setStatus('No hay variantes para exportar'); return; }
    const vcf = exportVCF(_variants, _viewState.contig);
    _downloadFile(vcf, 'synbio_variants.vcf', 'text/plain');
  }

  function _addFeature() {
    const input = _panel.querySelector('#ngs-feature-input');
    const val = input.value.trim();
    const m = val.match(/^(.+?):(\d+)-(\d+)(?::(\w+))?$/);
    if (!m) { _setStatus('Formato: nombre:start-end:tipo (ej: GFP:100-850:gene)'); return; }

    _viewState.features.push({
      name: m[1],
      start: parseInt(m[2]),
      end: parseInt(m[3]),
      type: m[4] || 'gene',
    });

    input.value = '';
    _refreshIGV();
    _setStatus(`Feature añadido: ${m[1]} ✓`);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  const CSS = `
/* ═══════ NGS Engine — 12.3 ═══════ */

.ngs-panel {
  display: none; flex-direction: column;
  background: #0d1117; border: 1px solid #30363d; border-radius: 8px;
  margin: var(--tool-surface-gap, 8px); overflow: hidden; min-height: 0; max-height: none; position: relative;
  height: calc(100% - (var(--tool-surface-gap, 8px) * 2));
}

.ngs-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 5px 10px; background: #161b22; border-bottom: 1px solid #21262d;
  user-select: none; flex-wrap: wrap; gap: 4px;
}
.ngs-title { color: #e6edf3; font-weight: 600; font-size: 13px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.ngs-toolbar { display: flex; gap: 3px; align-items: center; flex-wrap: wrap; }

.ngs-tab-group { display: flex; gap: 0; }
.ngs-tab {
  background: #21262d; color: #8b949e; border: 1px solid #30363d;
  padding: 3px 10px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer; transition: all .15s;
}
.ngs-tab:first-child { border-radius: 4px 0 0 4px; }
.ngs-tab:last-child { border-radius: 0 4px 4px 0; }
.ngs-tab.active { background: #388bfd22; color: #58a6ff; border-color: #388bfd; }
.ngs-tab:hover:not(.active) { color: #c9d1d9; }

.ngs-close { background: transparent; border: none; color: #8b949e; font-size: 14px; cursor: pointer; padding: 2px 4px; }
.ngs-close:hover { color: #f85149; }

.ngs-body { flex: 1; min-height: 0; overflow: hidden; }
.ngs-tab-content { display: none; height: 100%; min-width: 0; min-height: 0; }
.ngs-tab-content.active { display: flex; flex-direction: row; min-width: 0; min-height: 0; }

.ngs-main { flex: 1; min-width: 0; overflow: auto; display: flex; flex-direction: column; }
.ngs-sidebar { width: 250px; min-width: 200px; border-left: 1px solid #21262d; background: #161b22; overflow-y: auto; }

.ngs-section { border-bottom: 1px solid #21262d; }
.ngs-section-head {
  padding: 5px 8px; background: #0d1117; color: #e6edf3; font-weight: 600;
  font-size: 10px; font-family: "Segoe UI", sans-serif; text-transform: uppercase; letter-spacing: .5px;
}
.ngs-info-body { padding: 4px 8px; }
.ngs-info-row { display: flex; justify-content: space-between; padding: 1px 0; font-size: 10px; font-family: "Segoe UI", sans-serif; color: #8b949e; gap: 4px; }
.ngs-info-row b { color: #c9d1d9; font-weight: 600; text-align: right; word-break: break-all; }
.ngs-muted { color: #484f58; font-size: 10px; padding: 2px 0; font-family: "Segoe UI", sans-serif; }

/* Form */
.ngs-form-row { display: flex; gap: 4px; align-items: center; flex-wrap: wrap; padding: 4px 8px; }
.ngs-form-row label { color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; white-space: nowrap; }
.ngs-input {
  background: #0d1117; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 6px; font-family: "Courier New", monospace; font-size: 11px; min-width: 60px;
}
.ngs-input:focus { border-color: #58a6ff; outline: none; }
.ngs-input-sm { width: 100px; }
.ngs-input-xs { width: 55px; }
.ngs-select {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 2px 5px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
}

.ngs-btn {
  background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px;
  padding: 3px 8px; font-size: 10px; font-family: "Segoe UI", sans-serif; cursor: pointer;
  transition: background .15s; white-space: nowrap;
}
.ngs-btn:hover { background: #30363d; border-color: #484f58; color: #e6edf3; }
.ngs-btn-primary { background: #238636; color: #fff; border-color: #2ea043; }
.ngs-btn-primary:hover { background: #2ea043; }
.ngs-btn-sm { padding: 2px 6px; font-size: 9px; }

/* Drop zone */
.ngs-import-area { padding: 10px; }
.ngs-drop-zone {
  border: 2px dashed #30363d; border-radius: 8px; padding: 20px;
  text-align: center; cursor: pointer; transition: all .2s;
}
.ngs-drop-zone:hover, .ngs-drag-over { border-color: #58a6ff; background: #58a6ff0a; }
.ngs-drop-icon { font-size: 32px; margin-bottom: 6px; }
.ngs-drop-title { color: #e6edf3; font-size: 12px; font-weight: 600; font-family: "Segoe UI", sans-serif; }
.ngs-drop-sub { color: #8b949e; font-size: 10px; font-family: "Segoe UI", sans-serif; margin: 6px 0; }
.ngs-format-list { text-align: left; max-width: 400px; margin: 8px auto; }
.ngs-format { color: #6e7681; font-size: 9px; font-family: "Segoe UI", sans-serif; padding: 2px 0; }
.ngs-format b { color: #8b949e; }

/* Data preview */
.ngs-data-preview { padding: 0 10px 10px; overflow: auto; max-height: 300px; }
.ngs-data-table {
  width: 100%; border-collapse: collapse; font-size: 9px; font-family: "Courier New", monospace;
}
.ngs-data-table th {
  background: #161b22; color: #8b949e; padding: 3px 6px; border: 1px solid #21262d;
  position: sticky; top: 0; text-align: left; font-family: "Segoe UI", sans-serif;
}
.ngs-data-table td { padding: 2px 6px; border: 1px solid #21262d; color: #c9d1d9; }
.ngs-data-table tr:hover td { background: #161b22; }

/* Canvas */
.ngs-canvas { background: #0d1117; border: 1px solid #21262d; border-radius: 4px; margin: 4px 8px; }
.ngs-igv-canvas { min-height: 350px; }

/* Results area */
.ngs-results-area { padding: 4px 8px; }
.ngs-table-container { padding: 4px 8px; overflow: auto; max-height: 250px; }

/* Metric cards */
.ngs-metric-card {
  background: #161b22; border: 1px solid #21262d; border-radius: 6px;
  padding: 8px 14px; text-align: center; flex: 1;
}
.ngs-metric-val { font-size: 18px; font-weight: 700; color: #e6edf3; font-family: "Segoe UI", sans-serif; }
.ngs-metric-lbl { font-size: 9px; color: #6e7681; font-family: "Segoe UI", sans-serif; margin-top: 2px; }

/* Status */
.ngs-statusbar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 3px 10px; background: #0d1117; border-top: 1px solid #21262d;
  font-size: 10px; font-family: "Courier New", monospace; color: #6e7681;
}
.ngs-import-status { padding: 4px 10px; font-size: 10px; color: #8b949e; font-family: "Segoe UI", sans-serif; }
`;

  (function _injectCSS() {
    if (document.getElementById('ngs-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'ngs-engine-css';
    style.textContent = CSS;
    document.head.appendChild(style);
  })();


  // ═══════════════════════════════════════════════════════════════════════════
  // §11 — UTILITIES & PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _requireNode(mod) {
    if (typeof require === 'function') return require(mod);
    throw new Error(`Node module '${mod}' not available (Electron context required)`);
  }

  function _downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain' });
    const link = document.createElement('a');
    link.download = filename;
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
    _setStatus(`Descargado: ${filename} ✓`);
  }

  function _log(msg, level) {
    if (typeof window._synbioLog === 'function') window._synbioLog(msg, level);
    console.log(`[NGS] ${msg}`);
  }

  function _setStatus(text) {
    const el = _panel?.querySelector('#ngs-status');
    if (el) el.textContent = text;
  }

  function show()     { if (!_initialized) _initPanel(); if (_panel) _panel.style.display = 'flex'; }
  function hide()     { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle()   { isVisible() ? hide() : show(); }

  // ── Public API ──────────────────────────────────────────────

  return {
    // Panel
    show, hide, isVisible, toggle,

    // FASTQ
    parseFASTQ,
    writeFASTQ,

    // Quality
    detectAdapters,
    perBaseContent,

    // Trimming
    trimReads,
    callExternalTrimmer,

    // Mapping
    callExternalMapper,
    detectInstalledTools,

    // SAM
    parseSAM,

    // Coverage
    calculateCoverage,

    // Visualization
    renderIGVCoverage,

    // Variants
    callVariants,
    exportVCF,

    // Data access
    get fastqData() { return _fastqData; },
    get samData() { return _samData; },
    get coverageData() { return _coverageData; },
    get variants() { return _variants; },
    get viewState() { return { ..._viewState }; },

    // Constants
    ADAPTERS,
  };
})();
