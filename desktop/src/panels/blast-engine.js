/* ══════════════════════════════════════════════════════════════════════════════
 *  SynBio BLAST Engine — Real Sequence Homology Search
 *  SynBio Studio · Electron 28
 *
 *  Two backends:
 *    A) NCBI BLAST REST API (remote, always available)
 *       POST → https://blast.ncbi.nlm.nih.gov/blast/Blast.cgi  →  get RID
 *       GET  → poll with RID until Status=READY (30 s – 5 min)
 *       GET  → retrieve JSON2_S results
 *
 *    B) BLAST+ local (if installed)
 *       Detect blastn/blastp/blastx via PATH
 *       child_process.spawn('blastn', ['-query', '-', '-db', 'nt', ...])
 *       Instant results against local databases
 *
 *  All HTTP goes through window.synbio.fetchUrl() → Electron net module (main
 *  process) to bypass CORS / CSP restrictions.
 *
 *  Zero fake data. Every hit comes from NCBI or local BLAST+ output.
 * ══════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ──────────────────────────────────────────────────────────────────────────
     §1 — CONSTANTS
  ────────────────────────────────────────────────────────────────────────── */
  const NCBI_BLAST_URL = 'https://blast.ncbi.nlm.nih.gov/blast/Blast.cgi';

  /** NCBI database options — real database identifiers */
  const DATABASES = {
    nucleotide: [
      { value: 'nt',               label: 'nt — Nucleotide collection (nr/nt)' },
      { value: 'refseq_rna',       label: 'RefSeq RNA' },
      { value: 'refseq_genomic',   label: 'RefSeq Genomic' },
      { value: 'est',              label: 'EST (Expressed Sequence Tags)' },
      { value: 'env_nt',           label: 'Environmental (env_nt)' },
      { value: 'patnt',            label: 'Patent nucleotide' },
    ],
    protein: [
      { value: 'nr',               label: 'nr — Non-redundant protein' },
      { value: 'refseq_protein',   label: 'RefSeq Protein' },
      { value: 'swissprot',        label: 'SwissProt (curated)' },
      { value: 'pdb',              label: 'PDB — Protein Data Bank' },
      { value: 'env_nr',           label: 'Environmental (env_nr)' },
      { value: 'pataa',            label: 'Patent protein' },
    ],
  };

  /** Program → input/target type mapping */
  const PROGRAMS = {
    blastn:  { input: 'nucleotide', target: 'nucleotide', label: 'BLASTn — nucleotide vs nucleotide', megablast: true },
    blastp:  { input: 'protein',    target: 'protein',    label: 'BLASTp — protein vs protein' },
    blastx:  { input: 'nucleotide', target: 'protein',    label: 'BLASTx — translated nt vs protein' },
    tblastn: { input: 'protein',    target: 'nucleotide', label: 'tBLASTn — protein vs translated nt' },
    tblastx: { input: 'nucleotide', target: 'nucleotide', label: 'tBLASTx — translated nt vs translated nt' },
  };

  /* ──────────────────────────────────────────────────────────────────────────
     §2 — STATE   (one active job at a time to respect NCBI fair usage)
  ────────────────────────────────────────────────────────────────────────── */
  let _activeJob = null;   // { rid, program, database, query, status, startTime, pollTimer, callbacks }
  let _jobHistory = [];    // Completed jobs with results
  let _blastLocalAvailable = false;
  let _blastLocalPath = '';

  /* ──────────────────────────────────────────────────────────────────────────
     §3 — SEQUENCE VALIDATION
     Validates and cleans input sequences before submission.
  ────────────────────────────────────────────────────────────────────────── */
  function validateSequence(rawInput, program) {
    // Strip FASTA header(s)
    let seq = rawInput.trim();
    const lines = seq.split(/\r?\n/);
    const nonHeaderLines = lines.filter(l => !l.startsWith('>'));
    seq = nonHeaderLines.join('').replace(/\s+/g, '').toUpperCase();

    const isProteinProg = program === 'blastp' || program === 'tblastn';

    if (isProteinProg) {
      // Protein: standard amino acids + X (unknown) + * (stop)
      const cleaned = seq.replace(/[^ACDEFGHIKLMNPQRSTVWXY*]/g, '');
      if (cleaned.length < 6) {
        return { valid: false, error: 'Protein sequence too short (minimum 6 amino acids)', seq: '' };
      }
      if (cleaned.length !== seq.length) {
        const invalid = seq.replace(/[ACDEFGHIKLMNPQRSTVWXY*]/g, '');
        return { valid: false, error: `Invalid amino acid characters found: ${invalid.substring(0, 20)}`, seq: '' };
      }
      return { valid: true, seq: cleaned, type: 'protein', length: cleaned.length };
    }

    // Nucleotide: IUPAC codes
    const cleaned = seq.replace(/[^ACGTUNRYSWKMBDHV]/g, '');
    if (cleaned.length < 10) {
      return { valid: false, error: 'Nucleotide sequence too short (minimum 10 bases)', seq: '' };
    }
    // Warn if many ambiguous bases
    const ambiguous = (cleaned.match(/[^ACGTU]/g) || []).length;
    const ambiguousPct = (ambiguous / cleaned.length * 100).toFixed(1);

    return {
      valid: true,
      seq: cleaned,
      type: 'nucleotide',
      length: cleaned.length,
      ambiguousBases: ambiguous,
      ambiguousPct: parseFloat(ambiguousPct),
    };
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §4 — GC / BASIC STATS  (computed locally, NOT a BLAST result)
  ────────────────────────────────────────────────────────────────────────── */
  function computeQueryStats(seq) {
    const len = seq.length;
    let gc = 0, at = 0;
    for (const c of seq) {
      if (c === 'G' || c === 'C') gc++;
      if (c === 'A' || c === 'T' || c === 'U') at++;
    }
    return {
      length: len,
      gc: len > 0 ? (gc / len * 100).toFixed(1) : '0.0',
      at: len > 0 ? (at / len * 100).toFixed(1) : '0.0',
    };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §5 — NCBI BLAST REST API — SUBMIT
     POST to Blast.cgi with CMD=Put → returns RID (Request ID) + RTOE
     (estimated time to completion in seconds).

     API docs: https://blast.ncbi.nlm.nih.gov/doc/blast-help/developerinfo.html
  ════════════════════════════════════════════════════════════════════════ */
  async function submitNCBI(sequence, program, database, options = {}) {
    if (!window.synbio || !window.synbio.fetchUrl) {
      throw new Error('IPC fetchUrl not available — cannot reach NCBI');
    }

    if (_activeJob && _activeJob.status === 'WAITING') {
      throw new Error(`A BLAST search is already in progress (RID: ${_activeJob.rid}). Wait for it to complete or cancel it.`);
    }

    const evalue = options.evalue || '10';
    const hitlistSize = options.maxHits || 50;
    const wordSize = options.wordSize || '';
    const matrix = options.matrix || '';  // BLOSUM62, PAM250, etc.
    const gapOpen = options.gapOpen || '';
    const gapExtend = options.gapExtend || '';
    const filter = options.filter !== false ? 'L' : 'F'; // Low-complexity filter

    // Build POST body — application/x-www-form-urlencoded
    const params = new URLSearchParams();
    params.set('CMD', 'Put');
    params.set('PROGRAM', program);
    params.set('DATABASE', database);
    params.set('QUERY', sequence);
    params.set('EXPECT', String(evalue));
    params.set('HITLIST_SIZE', String(hitlistSize));
    params.set('FORMAT_TYPE', 'JSON2_S');
    params.set('COMPOSITION_BASED_STATISTICS', '2');
    params.set('AUTO_FORMAT', 'Semiauto');
    params.set('NCBI_GI', 'on');
    params.set('SHOW_OVERVIEW', 'on');
    params.set('FILTER', filter);

    if (program === 'blastn' && PROGRAMS.blastn.megablast) {
      params.set('MEGABLAST', 'on');
    }
    if (wordSize) params.set('WORD_SIZE', String(wordSize));
    if (matrix) params.set('MATRIX_NAME', matrix);
    if (gapOpen) params.set('GAPCOSTS', `${gapOpen} ${gapExtend || '1'}`);
    if (options.entrezQuery) params.set('ENTREZ_QUERY', options.entrezQuery);

    // Submit via Electron's net module (main process)
    const response = await window.synbio.fetchUrl(NCBI_BLAST_URL, {
      method: 'POST',
      body: params.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    if (!response.success) {
      throw new Error(`NCBI BLAST submission failed: ${response.error || 'Network error'}`);
    }

    const body = response.body || '';

    // Parse RID from the HTML/text response
    const ridMatch = body.match(/RID\s*=\s*(\S+)/);
    const rtoeMatch = body.match(/RTOE\s*=\s*(\d+)/);

    if (!ridMatch) {
      // Check for error messages from NCBI
      const errMatch = body.match(/<div class="error">(.*?)<\/div>/s) ||
                        body.match(/Message=(.*?)$/m) ||
                        body.match(/Error:\s*(.*?)$/m);
      const errMsg = errMatch ? errMatch[1].trim() : 'No RID returned by NCBI';
      throw new Error(`NCBI BLAST error: ${errMsg}`);
    }

    const rid = ridMatch[1];
    const rtoe = parseInt(rtoeMatch ? rtoeMatch[1] : '30', 10);

    _activeJob = {
      rid,
      rtoe,
      program,
      database,
      queryLength: sequence.length,
      evalue,
      maxHits: hitlistSize,
      status: 'WAITING',
      startTime: Date.now(),
      pollCount: 0,
      results: null,
      error: null,
      pollTimer: null,
      callbacks: { onProgress: null, onComplete: null, onError: null },
    };

    return { rid, rtoe, estimatedSeconds: rtoe };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §6 — NCBI BLAST REST API — POLL
     GET Blast.cgi?CMD=Get&FORMAT_TYPE=JSON2_S&RID=xxx
     Status values: WAITING, READY, FAILED, UNKNOWN
  ════════════════════════════════════════════════════════════════════════ */
  async function pollNCBI(rid) {
    if (!window.synbio || !window.synbio.fetchUrl) {
      throw new Error('IPC fetchUrl not available');
    }

    const checkUrl = `${NCBI_BLAST_URL}?CMD=Get&FORMAT_OBJECT=SearchInfo&RID=${encodeURIComponent(rid)}`;
    const response = await window.synbio.fetchUrl(checkUrl);

    if (!response.success) {
      throw new Error(`Poll failed: ${response.error}`);
    }

    const body = response.body || '';

    if (body.includes('Status=WAITING')) return { status: 'WAITING' };
    if (body.includes('Status=FAILED'))  return { status: 'FAILED', error: 'NCBI reports search FAILED' };
    if (body.includes('Status=UNKNOWN')) return { status: 'UNKNOWN', error: 'RID not found or expired' };

    if (body.includes('Status=READY')) {
      // Check ThereAreHits
      const hasHits = body.includes('ThereAreHits=yes');
      return { status: 'READY', hasHits };
    }

    // If none of the above, assume still waiting
    return { status: 'WAITING' };
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §7 — NCBI BLAST REST API — RETRIEVE RESULTS
     GET Blast.cgi?CMD=Get&FORMAT_TYPE=JSON2_S&RID=xxx
     Parses the BlastOutput2 JSON structure.
  ════════════════════════════════════════════════════════════════════════ */
  async function retrieveNCBI(rid) {
    if (!window.synbio || !window.synbio.fetchUrl) {
      throw new Error('IPC fetchUrl not available');
    }

    const url = `${NCBI_BLAST_URL}?CMD=Get&FORMAT_TYPE=JSON2_S&RID=${encodeURIComponent(rid)}`;
    const response = await window.synbio.fetchUrl(url);

    if (!response.success) {
      throw new Error(`Result retrieval failed: ${response.error}`);
    }

    const body = response.body || '';

    // Locate the JSON block in the response
    // NCBI sometimes wraps JSON in HTML; find the JSON start
    let jsonText = body;
    const jsonStart = body.indexOf('{"BlastOutput2"');
    if (jsonStart >= 0) {
      jsonText = body.substring(jsonStart);
      // Trim any trailing HTML
      const lastBrace = jsonText.lastIndexOf('}');
      if (lastBrace >= 0) jsonText = jsonText.substring(0, lastBrace + 1);
    } else {
      // Try to find any JSON structure
      const altStart = body.indexOf('{"report"');
      if (altStart >= 0) {
        jsonText = body.substring(altStart);
        const lastBrace = jsonText.lastIndexOf('}');
        if (lastBrace >= 0) jsonText = jsonText.substring(0, lastBrace + 1);
      }
    }

    let data;
    try {
      data = JSON.parse(jsonText);
    } catch (e) {
      throw new Error(`Failed to parse BLAST JSON results: ${e.message}\nFirst 500 chars: ${body.substring(0, 500)}`);
    }

    return parseBlastJSON(data);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §8 — PARSE BLAST JSON2_S FORMAT
     Structure: { BlastOutput2: [{ report: { results: { search: ... } } }] }
     or: { BlastOutput2: { report: { results: { search: ... } } } }
  ────────────────────────────────────────────────────────────────────────── */
  function parseBlastJSON(data) {
    let report;
    if (data.BlastOutput2) {
      const bo2 = Array.isArray(data.BlastOutput2) ? data.BlastOutput2[0] : data.BlastOutput2;
      report = bo2.report || bo2;
    } else if (data.report) {
      report = data.report;
    } else {
      report = data;
    }

    const search = report.results ? report.results.search : (report.search || null);
    if (!search) {
      return { hits: [], query_len: 0, stat: {}, message: 'No search results found in response' };
    }

    const queryLen = search.query_len || 0;
    const queryTitle = search.query_title || '';
    const stat = search.stat || {};
    const rawHits = search.hits || [];

    const hits = rawHits.map((hit, idx) => {
      const descriptions = hit.description || [];
      const desc0 = descriptions[0] || {};
      const hsps = hit.hsps || [];

      // Parse each HSP (High-Scoring Segment Pair)
      const parsedHsps = hsps.map(hsp => ({
        bitScore:     hsp.bit_score || 0,
        score:        hsp.score || 0,
        evalue:       hsp.evalue !== undefined ? hsp.evalue : 999,
        identity:     hsp.identity || 0,
        positive:     hsp.positive || 0,
        gaps:         hsp.gaps || 0,
        alignLen:     hsp.align_len || 0,
        queryFrom:    hsp.query_from || 0,
        queryTo:      hsp.query_to || 0,
        hitFrom:      hsp.hit_from || 0,
        hitTo:        hsp.hit_to || 0,
        queryStrand:  hsp.query_strand || '',
        hitStrand:    hsp.hit_strand || '',
        qseq:        hsp.qseq || '',
        hseq:        hsp.hseq || '',
        midline:     hsp.midline || '',
        identityPct: hsp.align_len > 0 ? (hsp.identity / hsp.align_len * 100) : 0,
        positivePct: hsp.align_len > 0 ? ((hsp.positive || hsp.identity) / hsp.align_len * 100) : 0,
        gapsPct:     hsp.align_len > 0 ? ((hsp.gaps || 0) / hsp.align_len * 100) : 0,
        queryCoverage: queryLen > 0 ? ((hsp.query_to - hsp.query_from + 1) / queryLen * 100) : 0,
      }));

      // Best HSP by bit_score
      const bestHsp = parsedHsps.length > 0 ?
        parsedHsps.reduce((a, b) => a.bitScore > b.bitScore ? a : b) : null;

      // Total coverage across all HSPs (union of query ranges)
      const coveredRanges = parsedHsps.map(h => [h.queryFrom, h.queryTo]);
      const totalCoverage = queryLen > 0 ? (computeUnionLength(coveredRanges) / queryLen * 100) : 0;

      return {
        rank: idx + 1,
        accession: desc0.accession || '',
        title:     desc0.title || desc0.sciname || '',
        taxid:     desc0.taxid || '',
        sciname:   desc0.sciname || '',
        id:        desc0.id || '',
        hsps:      parsedHsps,
        bestHsp,
        totalCoverage,
        descriptions,
      };
    });

    return {
      hits,
      query_len: queryLen,
      query_title: queryTitle,
      stat: {
        dbNum:    stat.db_num || 0,
        dbLen:    stat.db_len || 0,
        hspLen:   stat.hsp_len || 0,
        effSpace: stat.eff_space || 0,
        kappa:    stat.kappa || 0,
        lambda:   stat.lambda || 0,
        entropy:  stat.entropy || 0,
      },
    };
  }

  /** Compute union length of integer ranges [[start,end], ...] */
  function computeUnionLength(ranges) {
    if (ranges.length === 0) return 0;
    const sorted = ranges.map(([a, b]) => [Math.min(a, b), Math.max(a, b)]).sort((a, b) => a[0] - b[0]);
    let total = 0, curStart = sorted[0][0], curEnd = sorted[0][1];
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i][0] <= curEnd + 1) {
        curEnd = Math.max(curEnd, sorted[i][1]);
      } else {
        total += curEnd - curStart + 1;
        curStart = sorted[i][0];
        curEnd = sorted[i][1];
      }
    }
    total += curEnd - curStart + 1;
    return total;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §9 — FULL NCBI BLAST WORKFLOW (submit → poll → retrieve)
     Manages the complete async lifecycle with callbacks.
  ════════════════════════════════════════════════════════════════════════ */
  async function runNCBIBlast(sequence, program, database, options = {}, callbacks = {}) {
    const { onSubmitted, onPolling, onComplete, onError } = callbacks;

    try {
      // 1. Validate
      const validated = validateSequence(sequence, program);
      if (!validated.valid) {
        throw new Error(validated.error);
      }

      // 2. Submit
      const submission = await submitNCBI(validated.seq, program, database, options);
      const { rid, rtoe } = submission;

      if (onSubmitted) {
        onSubmitted({ rid, rtoe, queryLength: validated.length, queryType: validated.type });
      }

      // 3. Poll loop
      // NCBI guidelines: wait at least RTOE seconds before first poll,
      // then poll every 10-15 seconds. Don't poll faster than every 5 seconds.
      const firstDelay = Math.max(5000, rtoe * 1000);
      const pollInterval = Math.max(10000, Math.min(30000, rtoe * 500));
      const maxAttempts = 120;  // ~20 minutes max wait
      let attempts = 0;

      await new Promise((resolve, reject) => {
        const doPoll = async () => {
          attempts++;
          _activeJob.pollCount = attempts;

          if (onPolling) {
            const elapsed = ((Date.now() - _activeJob.startTime) / 1000).toFixed(0);
            onPolling({ rid, attempt: attempts, maxAttempts, elapsed, status: 'WAITING' });
          }

          try {
            const pollResult = await pollNCBI(rid);

            if (pollResult.status === 'READY') {
              _activeJob.status = 'READY';
              resolve();
              return;
            }

            if (pollResult.status === 'FAILED' || pollResult.status === 'UNKNOWN') {
              _activeJob.status = 'FAILED';
              _activeJob.error = pollResult.error;
              reject(new Error(pollResult.error || 'BLAST search failed'));
              return;
            }

            // Still WAITING
            if (attempts >= maxAttempts) {
              _activeJob.status = 'TIMEOUT';
              reject(new Error(`BLAST search timed out after ${maxAttempts} polling attempts (~${Math.round(maxAttempts * pollInterval / 60000)} min). RID: ${rid} — check results manually at NCBI.`));
              return;
            }

            _activeJob.pollTimer = setTimeout(doPoll, pollInterval);
          } catch (err) {
            // Network glitch — retry a few more times
            if (attempts < maxAttempts) {
              _activeJob.pollTimer = setTimeout(doPoll, pollInterval * 2);
            } else {
              reject(err);
            }
          }
        };

        // First poll after RTOE delay
        _activeJob.pollTimer = setTimeout(doPoll, firstDelay);
      });

      // 4. Retrieve results
      const results = await retrieveNCBI(rid);
      _activeJob.status = 'COMPLETE';
      _activeJob.results = results;

      // Archive in history
      _jobHistory.push({
        rid,
        program,
        database,
        queryLength: validated.length,
        hitCount: results.hits.length,
        completedAt: new Date().toISOString(),
        results,
      });
      if (_jobHistory.length > 20) _jobHistory.shift();

      if (onComplete) {
        onComplete(results);
      }

      _activeJob = null;
      return results;

    } catch (err) {
      if (_activeJob) {
        _activeJob.status = 'ERROR';
        _activeJob.error = err.message;
      }
      if (onError) onError(err);
      _activeJob = null;
      throw err;
    }
  }

  /** Cancel an active NCBI BLAST search */
  function cancelNCBI() {
    if (_activeJob && _activeJob.pollTimer) {
      clearTimeout(_activeJob.pollTimer);
      _activeJob.status = 'CANCELLED';
      _activeJob = null;
      return true;
    }
    return false;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §10 — LOCAL BLAST+ EXECUTION
     Uses child_process.spawn (via IPC) if BLAST+ is installed locally.
     Requires: blastn, blastp, blastx, tblastn, tblastx + local DBs.
  ════════════════════════════════════════════════════════════════════════ */
  async function detectLocalBlast() {
    _blastLocalAvailable = false;
    _blastLocalPath = '';

    if (!window.synbio || !window.synbio.checkTool) return false;

    try {
      const result = await window.synbio.checkTool('blastn');
      if (result && result.found) {
        _blastLocalAvailable = true;
        _blastLocalPath = result.path || 'blastn';
        return true;
      }
    } catch {}
    return false;
  }

  async function runLocalBlast(sequence, program, database, options = {}) {
    if (!window.synbio || !window.synbio.runBlastLocal) {
      throw new Error('Local BLAST+ IPC not available. Install BLAST+ and restart.');
    }

    const validated = validateSequence(sequence, program);
    if (!validated.valid) throw new Error(validated.error);

    const result = await window.synbio.runBlastLocal({
      program,
      database,
      query: validated.seq,
      evalue: options.evalue || '10',
      maxTargetSeqs: options.maxHits || 50,
      outfmt: '15',  // JSON output format (BLAST+ -outfmt 15)
      wordSize: options.wordSize || undefined,
      matrix: options.matrix || undefined,
      numThreads: options.threads || 2,
    });

    if (!result.success) {
      throw new Error(`Local BLAST+ failed: ${result.error}`);
    }

    // Parse output (outfmt 15 = single-file JSON)
    try {
      const data = JSON.parse(result.output);
      return parseBlastJSON(data);
    } catch (e) {
      throw new Error(`Failed to parse BLAST+ JSON output: ${e.message}`);
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     §11 — UI PANEL RENDERING
     Renders the BLAST panel inside the SynBio Studio tool-panels framework.
  ════════════════════════════════════════════════════════════════════════ */
  function renderBlastPanel() {
    const TP = window.ToolPanels;
    if (!TP || !TP._helpers) return;
    const { openPanel } = TP._helpers;

    // Detect local BLAST+ in background
    detectLocalBlast();

    const dbOptionsNt = DATABASES.nucleotide.map(d =>
      `<option value="${d.value}">${esc(d.label)}</option>`
    ).join('');
    const dbOptionsPr = DATABASES.protein.map(d =>
      `<option value="${d.value}">${esc(d.label)}</option>`
    ).join('');

    const html = `
      <div class="tp-section">
        <h3>🔍 BLAST — Real Sequence Homology Search</h3>
        <p class="tp-desc">Search NCBI databases using the real BLAST REST API. Results are returned directly from NCBI servers — zero simulated data.</p>

        <div class="blast-mode-toggle" id="blastModeToggle">
          <button class="blast-mode-btn active" data-mode="remote" id="blastModeRemote">
            🌐 NCBI BLAST (Remote)
          </button>
          <button class="blast-mode-btn" data-mode="local" id="blastModeLocal">
            💻 BLAST+ Local
          </button>
        </div>

        <div class="blast-local-status" id="blastLocalStatus"></div>

        <label class="tp-label">Query Sequence <span class="blast-format-hint">(FASTA or raw sequence)</span></label>
        <textarea id="blast_seq" class="tp-textarea" rows="5" spellcheck="false"
          placeholder="Paste nucleotide or protein sequence here...&#10;>my_sequence&#10;ATGAAAGCGATTATTGGTCTGGGTGCTTACAATGCCGATGGCGTGTCC..."></textarea>
        <div class="blast-seq-stats" id="blastSeqStats"></div>

        <div class="tp-row">
          <div class="tp-field">
            <label class="tp-label">Program</label>
            <select id="blast_program" class="tp-select">
              <option value="blastn">BLASTn — nucleotide → nucleotide</option>
              <option value="blastp">BLASTp — protein → protein</option>
              <option value="blastx">BLASTx — translated nt → protein</option>
              <option value="tblastn">tBLASTn — protein → translated nt</option>
              <option value="tblastx">tBLASTx — translated nt → translated nt</option>
            </select>
          </div>
          <div class="tp-field">
            <label class="tp-label">Database</label>
            <select id="blast_database" class="tp-select">
              ${dbOptionsNt}
            </select>
          </div>
        </div>

        <details class="blast-advanced">
          <summary>Advanced Parameters</summary>
          <div class="tp-row">
            <div class="tp-field">
              <label class="tp-label">E-value threshold</label>
              <input type="text" id="blast_evalue" class="tp-input" value="10" placeholder="10">
            </div>
            <div class="tp-field">
              <label class="tp-label">Max results</label>
              <input type="number" id="blast_maxhits" class="tp-input" value="50" min="1" max="5000">
            </div>
          </div>
          <div class="tp-row">
            <div class="tp-field">
              <label class="tp-label">Word size</label>
              <input type="number" id="blast_wordsize" class="tp-input" placeholder="Auto">
            </div>
            <div class="tp-field">
              <label class="tp-label">Matrix (protein only)</label>
              <select id="blast_matrix" class="tp-select">
                <option value="">Auto</option>
                <option value="BLOSUM62">BLOSUM62 (default)</option>
                <option value="BLOSUM45">BLOSUM45</option>
                <option value="BLOSUM80">BLOSUM80</option>
                <option value="PAM30">PAM30</option>
                <option value="PAM70">PAM70</option>
                <option value="PAM250">PAM250</option>
              </select>
            </div>
          </div>
          <div class="tp-row">
            <div class="tp-field">
              <label class="tp-label">Entrez query filter</label>
              <input type="text" id="blast_entrez" class="tp-input" placeholder='e.g. "Escherichia coli"[organism]'>
            </div>
            <div class="tp-field">
              <label class="tp-label">Low complexity filter</label>
              <select id="blast_filter" class="tp-select">
                <option value="on">On (recommended)</option>
                <option value="off">Off</option>
              </select>
            </div>
          </div>
        </details>

        <div class="tp-actions">
          <button class="tp-btn primary" id="blast_submit">🔍 Run BLAST</button>
          <button class="tp-btn" id="blast_cancel" style="display:none;">✕ Cancel</button>
          <button class="tp-btn" id="blast_from_editor">📋 Load from Editor</button>
        </div>
      </div>

      <div class="tp-section" id="blast_progress_section" style="display:none;">
        <h3>Search Progress</h3>
        <div class="blast-progress-box" id="blastProgressBox">
          <div class="blast-progress-bar-outer">
            <div class="blast-progress-bar-inner" id="blastProgressBar"></div>
          </div>
          <div class="blast-progress-text" id="blastProgressText">Initializing...</div>
        </div>
      </div>

      <div class="tp-section" id="blast_results_section" style="display:none;">
        <h3 id="blast_results_title">Results</h3>
        <div class="tp-metrics" id="blast_metrics"></div>
        <div id="blast_results_table"></div>
        <div id="blast_alignment_detail" style="display:none;margin-top:12px;">
          <h4>Alignment Detail</h4>
          <pre class="blast-alignment" id="blast_alignment_pre"></pre>
        </div>
        <div id="blast_report" style="margin-top:12px;"></div>
      </div>
    `;

    openPanel('BLAST Sequence Search', '🔍', html);

    // Set up event bindings after panel is rendered
    setTimeout(() => bindBlastEvents(), 50);
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §12 — BLAST PANEL EVENT BINDINGS
  ────────────────────────────────────────────────────────────────────────── */
  function bindBlastEvents() {
    const seqEl = document.getElementById('blast_seq');
    const progEl = document.getElementById('blast_program');
    const dbEl = document.getElementById('blast_database');
    const submitBtn = document.getElementById('blast_submit');
    const cancelBtn = document.getElementById('blast_cancel');
    const editorBtn = document.getElementById('blast_from_editor');
    const modeRemoteBtn = document.getElementById('blastModeRemote');
    const modeLocalBtn = document.getElementById('blastModeLocal');

    // Update DB options when program changes
    if (progEl && dbEl) {
      progEl.addEventListener('change', () => {
        const prog = progEl.value;
        const targetType = PROGRAMS[prog] ? PROGRAMS[prog].target : 'nucleotide';
        const dbs = DATABASES[targetType] || DATABASES.nucleotide;
        dbEl.innerHTML = dbs.map(d => `<option value="${d.value}">${esc(d.label)}</option>`).join('');
      });
    }

    // Live sequence stats
    if (seqEl) {
      seqEl.addEventListener('input', () => {
        const raw = seqEl.value;
        const cleaned = raw.replace(/^>.*$/gm, '').replace(/\s/g, '').toUpperCase();
        const statsEl = document.getElementById('blastSeqStats');
        if (statsEl && cleaned.length > 0) {
          const stats = computeQueryStats(cleaned);
          const isProtein = /[DEFHIKLMPQRSVWY]/i.test(cleaned);
          statsEl.textContent = `${cleaned.length} ${isProtein ? 'aa' : 'bp'} | GC: ${stats.gc}%`;
          statsEl.style.display = '';
        } else if (statsEl) {
          statsEl.style.display = 'none';
        }
      });
    }

    // Mode toggle
    if (modeRemoteBtn) {
      modeRemoteBtn.addEventListener('click', () => {
        modeRemoteBtn.classList.add('active');
        modeLocalBtn.classList.remove('active');
      });
    }
    if (modeLocalBtn) {
      modeLocalBtn.addEventListener('click', () => {
        modeLocalBtn.classList.add('active');
        modeRemoteBtn.classList.remove('active');
        updateLocalBlastStatus();
      });
    }

    // Load from editor
    if (editorBtn) {
      editorBtn.addEventListener('click', () => {
        const editor = window._synbioState && window._synbioState.editor;
        if (editor) {
          const sel = editor.getModel().getValueInRange(editor.getSelection());
          if (sel && sel.trim().length > 5) {
            seqEl.value = sel.trim();
          } else {
            // Try to extract sequence from code
            const text = editor.getValue();
            const match = text.match(/(?:sequence|gene|seq)\s*[:=]\s*"?([A-Za-z]+)"?/);
            if (match) {
              seqEl.value = match[1];
            } else {
              const raw = text.replace(/[^A-Za-z\n>]/g, '');
              seqEl.value = raw;
            }
          }
          seqEl.dispatchEvent(new Event('input'));
        }
      });
    }

    // Cancel
    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        if (cancelNCBI()) {
          showProgress('Cancelled by user.', 0, true);
          cancelBtn.style.display = 'none';
          submitBtn.disabled = false;
        }
      });
    }

    // SUBMIT — the main action
    if (submitBtn) {
      submitBtn.addEventListener('click', async () => {
        const sequence = (seqEl ? seqEl.value : '').trim();
        const program = progEl ? progEl.value : 'blastn';
        const database = dbEl ? dbEl.value : 'nt';
        const evalue = document.getElementById('blast_evalue')?.value || '10';
        const maxHits = parseInt(document.getElementById('blast_maxhits')?.value) || 50;
        const wordSize = document.getElementById('blast_wordsize')?.value || '';
        const matrix = document.getElementById('blast_matrix')?.value || '';
        const entrezQuery = document.getElementById('blast_entrez')?.value || '';
        const filterOn = document.getElementById('blast_filter')?.value !== 'off';
        const isLocal = modeLocalBtn && modeLocalBtn.classList.contains('active');

        if (!sequence) {
          showError('Please enter a query sequence.');
          return;
        }

        // Validate
        const validated = validateSequence(sequence, program);
        if (!validated.valid) {
          showError(validated.error);
          return;
        }

        submitBtn.disabled = true;
        cancelBtn.style.display = '';
        showProgressSection(true);
        hideResults();

        const options = {
          evalue, maxHits, wordSize, matrix, entrezQuery,
          filter: filterOn,
        };

        try {
          let results;

          if (isLocal && _blastLocalAvailable) {
            // ── Local BLAST+ ──
            showProgress('Running local BLAST+...', 50, false);
            results = await runLocalBlast(sequence, program, database, options);
          } else {
            // ── Remote NCBI ──
            results = await runNCBIBlast(validated.seq, program, database, options, {
              onSubmitted: ({ rid, rtoe }) => {
                showProgress(`Submitted to NCBI. RID: ${rid} — estimated wait: ~${rtoe}s`, 10, false);
              },
              onPolling: ({ rid, attempt, maxAttempts, elapsed }) => {
                const pct = Math.min(90, 10 + (attempt / maxAttempts) * 80);
                showProgress(`Waiting for NCBI... (${elapsed}s elapsed, poll ${attempt}/${maxAttempts}) RID: ${rid}`, pct, false);
              },
              onComplete: () => {
                showProgress('Results received from NCBI!', 100, false);
              },
              onError: (err) => {
                showProgress(`Error: ${err.message}`, 0, true);
              },
            });
          }

          displayResults(results, program, database, validated);

        } catch (err) {
          showError(err.message);
        } finally {
          submitBtn.disabled = false;
          cancelBtn.style.display = 'none';
        }
      });
    }

    // Update local BLAST status on load
    updateLocalBlastStatus();
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §13 — DISPLAY RESULTS
  ────────────────────────────────────────────────────────────────────────── */
  function displayResults(results, program, database, validated) {
    const TP = window.ToolPanels;
    const resultTable = TP && TP._helpers ? TP._helpers.resultTable : null;

    const section = document.getElementById('blast_results_section');
    if (section) section.style.display = '';

    const titleEl = document.getElementById('blast_results_title');
    if (titleEl) {
      titleEl.textContent = `Results — ${results.hits.length} hit${results.hits.length !== 1 ? 's' : ''} found`;
    }

    // ── Metrics ──
    const metricsEl = document.getElementById('blast_metrics');
    if (metricsEl) {
      const topIdentity = results.hits.length > 0 && results.hits[0].bestHsp
        ? results.hits[0].bestHsp.identityPct.toFixed(1) + '%' : '—';
      const topEvalue = results.hits.length > 0 && results.hits[0].bestHsp
        ? results.hits[0].bestHsp.evalue.toExponential(1) : '—';
      const metrics = [
        { val: validated.length + (validated.type === 'protein' ? ' aa' : ' bp'), lbl: 'Query Length' },
        { val: String(results.hits.length), lbl: 'Hits', color: results.hits.length > 0 ? '#3fb950' : '#f85149' },
        { val: topIdentity, lbl: 'Top Identity', color: '#58a6ff' },
        { val: topEvalue, lbl: 'Top E-value' },
        { val: program.toUpperCase(), lbl: 'Program' },
        { val: database, lbl: 'Database' },
      ];
      metricsEl.innerHTML = metrics.map(m =>
        `<div class="tp-metric"><span class="tp-metric-val"${m.color ? ` style="color:${m.color}"` : ''}>${m.val}</span><span class="tp-metric-lbl">${m.lbl}</span></div>`
      ).join('');
    }

    // ── Results Table ──
    const tableEl = document.getElementById('blast_results_table');
    if (tableEl) {
      if (results.hits.length === 0) {
        tableEl.innerHTML = resultTable
          ? resultTable(['Result'], [['No significant hits found with the given parameters.']])
          : '<p>No significant hits found.</p>';
      } else {
        const headers = ['#', 'Description', 'Accession', 'Identity', 'Coverage', 'E-value', 'Bit Score', 'Alignment'];

        const rows = results.hits.map(hit => {
          const h = hit.bestHsp;
          if (!h) return [hit.rank, hit.title, hit.accession, '—', '—', '—', '—', ''];

          const accLink = hit.accession
            ? `<a href="https://www.ncbi.nlm.nih.gov/nuccore/${encodeURIComponent(hit.accession)}" target="_blank" rel="noopener" style="color:#58a6ff;text-decoration:none">${esc(hit.accession)}</a>`
            : '—';

          const identityColor = h.identityPct >= 95 ? '#3fb950' : h.identityPct >= 80 ? '#d29922' : '#f85149';
          const coverageColor = hit.totalCoverage >= 90 ? '#3fb950' : hit.totalCoverage >= 50 ? '#d29922' : '#f85149';

          return [
            String(hit.rank),
            `<span title="${esc(hit.title)}">${esc(hit.title.length > 70 ? hit.title.substring(0, 67) + '...' : hit.title)}</span>`,
            accLink,
            `<span style="color:${identityColor};font-weight:600">${h.identityPct.toFixed(1)}%</span>`,
            `<span style="color:${coverageColor}">${hit.totalCoverage.toFixed(1)}%</span>`,
            formatEvalue(h.evalue),
            String(Math.round(h.bitScore)),
            `<button class="blast-align-btn" data-hit="${hit.rank - 1}" title="Show alignment">👁️</button>`,
          ];
        });

        if (resultTable) {
          tableEl.innerHTML = resultTable(headers, rows);
        } else {
          // Fallback table render
          tableEl.innerHTML = `<table class="tp-table"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
        }

        // Bind alignment buttons
        tableEl.querySelectorAll('.blast-align-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const hitIdx = parseInt(btn.dataset.hit);
            showAlignment(results.hits[hitIdx]);
          });
        });
      }
    }

    // ── Report section ──
    const reportEl = document.getElementById('blast_report');
    if (reportEl) {
      const items = [];

      if (_activeJob) {
        items.push(`<div class="tp-report-item info">ℹ️ RID: ${_activeJob.rid} — <a href="${NCBI_BLAST_URL}?CMD=Get&RID=${_activeJob.rid}" target="_blank" rel="noopener" style="color:#58a6ff">View on NCBI</a></div>`);
      }

      if (results.hits.length > 0) {
        items.push(`<div class="tp-report-item safe">✅ ${results.hits.length} hit(s) found in ${database} (${program.toUpperCase()})</div>`);
        const top = results.hits[0];
        if (top.bestHsp && top.bestHsp.identityPct >= 99) {
          items.push(`<div class="tp-report-item safe">🎯 Top hit: ${top.bestHsp.identityPct.toFixed(1)}% identity — likely exact match or very close homolog</div>`);
        } else if (top.bestHsp && top.bestHsp.identityPct >= 80) {
          items.push(`<div class="tp-report-item info">📊 Top hit: ${top.bestHsp.identityPct.toFixed(1)}% identity — significant homology</div>`);
        }
      } else {
        items.push(`<div class="tp-report-item warning">⚠️ No significant hits found. Consider: relaxing E-value, trying a different database, or checking sequence quality.</div>`);
      }

      if (results.stat && results.stat.dbNum) {
        items.push(`<div class="tp-report-item info">📚 Database: ${results.stat.dbNum.toLocaleString()} sequences, ${results.stat.dbLen.toLocaleString()} total letters</div>`);
      }

      reportEl.innerHTML = `<div class="tp-report">${items.join('')}</div>`;
    }

    // Log
    const TP2 = window.ToolPanels;
    if (TP2 && TP2._helpers && TP2._helpers.log) {
      TP2._helpers.log(`BLAST: ${results.hits.length} hits (${program}/${database})`, 'success');
    }
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §14 — SHOW ALIGNMENT DETAIL
     Displays the actual HSP alignment (query/midline/subject).
  ────────────────────────────────────────────────────────────────────────── */
  function showAlignment(hit) {
    const detailEl = document.getElementById('blast_alignment_detail');
    const preEl = document.getElementById('blast_alignment_pre');
    if (!detailEl || !preEl || !hit) return;

    detailEl.style.display = '';

    let text = `>  ${hit.title}\n`;
    text += `   Accession: ${hit.accession}\n\n`;

    hit.hsps.forEach((hsp, i) => {
      text += `--- HSP ${i + 1} ---\n`;
      text += `  Score: ${Math.round(hsp.bitScore)} bits (${hsp.score})   E-value: ${formatEvalue(hsp.evalue)}\n`;
      text += `  Identity: ${hsp.identity}/${hsp.alignLen} (${hsp.identityPct.toFixed(1)}%)`;
      if (hsp.positive) text += `   Positive: ${hsp.positive}/${hsp.alignLen} (${hsp.positivePct.toFixed(1)}%)`;
      if (hsp.gaps > 0) text += `   Gaps: ${hsp.gaps}/${hsp.alignLen} (${hsp.gapsPct.toFixed(1)}%)`;
      text += '\n';
      if (hsp.queryStrand) text += `  Strand: ${hsp.queryStrand}/${hsp.hitStrand}\n`;
      text += '\n';

      // Show alignment in blocks of 60 characters
      const blockSize = 60;
      const totalLen = hsp.qseq ? hsp.qseq.length : 0;
      for (let pos = 0; pos < totalLen; pos += blockSize) {
        const qBlock    = hsp.qseq    ? hsp.qseq.substring(pos, pos + blockSize)    : '';
        const midBlock  = hsp.midline ? hsp.midline.substring(pos, pos + blockSize)  : '';
        const sBlock    = hsp.hseq    ? hsp.hseq.substring(pos, pos + blockSize)     : '';

        const qPos = hsp.queryFrom + pos;
        const sPos = hsp.hitFrom + pos;

        text += `Query ${String(qPos).padStart(7)}  ${qBlock}  ${qPos + qBlock.length - 1}\n`;
        text += `             ${' '.repeat(String(qPos).length > 7 ? 0 : 7 - String(qPos).length)}${midBlock}\n`;
        text += `Sbjct ${String(sPos).padStart(7)}  ${sBlock}  ${sPos + sBlock.length - 1}\n\n`;
      }
    });

    preEl.textContent = text;
    detailEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §15 — UI HELPERS
  ────────────────────────────────────────────────────────────────────────── */
  function showProgressSection(visible) {
    const el = document.getElementById('blast_progress_section');
    if (el) el.style.display = visible ? '' : 'none';
  }

  function showProgress(text, pct, isError) {
    const bar = document.getElementById('blastProgressBar');
    const txt = document.getElementById('blastProgressText');
    if (bar) {
      bar.style.width = pct + '%';
      bar.style.background = isError ? '#f85149' : (pct >= 100 ? '#3fb950' : '#58a6ff');
    }
    if (txt) {
      txt.textContent = text;
      txt.style.color = isError ? '#f85149' : '#c9d1d9';
    }
  }

  function hideResults() {
    const el = document.getElementById('blast_results_section');
    if (el) el.style.display = 'none';
    const detail = document.getElementById('blast_alignment_detail');
    if (detail) detail.style.display = 'none';
  }

  function showError(msg) {
    showProgressSection(true);
    showProgress(`Error: ${msg}`, 0, true);

    const reportEl = document.getElementById('blast_report');
    if (reportEl) {
      const section = document.getElementById('blast_results_section');
      if (section) section.style.display = '';
      reportEl.innerHTML = `<div class="tp-report"><div class="tp-report-item danger">❌ ${esc(msg)}</div></div>`;
    }
  }

  function updateLocalBlastStatus() {
    const el = document.getElementById('blastLocalStatus');
    if (!el) return;
    if (_blastLocalAvailable) {
      el.innerHTML = `<span style="color:#3fb950">✓ BLAST+ detected at ${esc(_blastLocalPath)}</span>`;
    } else {
      el.innerHTML = `<span style="color:#8b949e">BLAST+ not detected. <a href="https://blast.ncbi.nlm.nih.gov/doc/blast-help/downloadblastdata.html" target="_blank" style="color:#58a6ff">Install BLAST+</a> for local searches.</span>`;
    }
  }

  function formatEvalue(e) {
    if (e === undefined || e === null) return '—';
    if (e === 0) return '0.0';
    if (e < 0.001) return e.toExponential(1);
    return String(parseFloat(e.toFixed(4)));
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ──────────────────────────────────────────────────────────────────────────
     §16 — STYLES INJECTION
  ────────────────────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('blast-engine-styles')) return;
    const style = document.createElement('style');
    style.id = 'blast-engine-styles';
    style.textContent = `
      /* ── BLAST Engine Styles ─────────────────────────────── */

      .blast-mode-toggle {
        display: flex; gap: 4px; margin-bottom: 12px;
      }
      .blast-mode-btn {
        flex: 1; padding: 6px 12px; border: 1px solid #30363d; background: #0d1117;
        color: #8b949e; font-size: 11px; cursor: pointer; border-radius: 4px;
        transition: all 0.15s; font-weight: 600;
      }
      .blast-mode-btn:hover { border-color: #58a6ff; color: #c9d1d9; }
      .blast-mode-btn.active {
        background: rgba(88,166,255,0.1); border-color: #58a6ff; color: #58a6ff;
      }

      .blast-local-status {
        font-size: 10px; margin-bottom: 8px; padding: 4px 8px;
        background: rgba(139,148,158,0.05); border-radius: 3px;
      }

      .blast-format-hint { font-size: 10px; color: #484f58; font-weight: 400; }

      .blast-seq-stats {
        font-size: 10px; color: #58a6ff; font-family: 'Cascadia Code', monospace;
        padding: 2px 0; display: none;
      }

      .blast-advanced {
        margin: 8px 0; padding: 8px; border: 1px solid #21262d; border-radius: 4px;
        background: rgba(13,17,23,0.5);
      }
      .blast-advanced summary {
        cursor: pointer; color: #8b949e; font-size: 11px; font-weight: 600;
        user-select: none;
      }
      .blast-advanced summary:hover { color: #c9d1d9; }
      .blast-advanced[open] summary { margin-bottom: 8px; }

      .blast-progress-box {
        padding: 12px; background: #161b22; border-radius: 6px;
        border: 1px solid #21262d;
      }
      .blast-progress-bar-outer {
        height: 6px; background: #21262d; border-radius: 3px; overflow: hidden;
        margin-bottom: 8px;
      }
      .blast-progress-bar-inner {
        height: 100%; background: #58a6ff; border-radius: 3px;
        transition: width 0.5s ease, background 0.3s;
        width: 0%;
      }
      .blast-progress-text {
        font-size: 11px; color: #c9d1d9; font-family: 'Cascadia Code', monospace;
        word-break: break-all;
      }

      .blast-align-btn {
        background: none; border: 1px solid #30363d; color: #8b949e;
        cursor: pointer; padding: 1px 6px; border-radius: 3px; font-size: 11px;
        transition: all 0.1s;
      }
      .blast-align-btn:hover { border-color: #58a6ff; color: #58a6ff; background: rgba(88,166,255,0.1); }

      .blast-alignment {
        background: #0d1117; border: 1px solid #21262d; border-radius: 4px;
        padding: 12px; font-size: 11px; line-height: 1.5;
        font-family: 'Cascadia Code', 'JetBrains Mono', Consolas, monospace;
        color: #c9d1d9; overflow-x: auto; max-height: 400px; overflow-y: auto;
        white-space: pre; tab-size: 2;
      }
    `;
    document.head.appendChild(style);
  }

  // Inject styles on load
  injectStyles();

  /* ──────────────────────────────────────────────────────────────────────────
     §17 — PUBLIC API
  ────────────────────────────────────────────────────────────────────────── */
  window.BlastEngine = {
    // Full NCBI workflow
    runNCBIBlast,
    submitNCBI,
    pollNCBI,
    retrieveNCBI,
    cancelNCBI,

    // Local BLAST+
    runLocalBlast,
    detectLocalBlast,
    isLocalAvailable: () => _blastLocalAvailable,

    // Parsing
    parseBlastJSON,
    validateSequence,
    computeQueryStats,

    // UI
    renderBlastPanel,

    // State
    getActiveJob: () => _activeJob,
    getJobHistory: () => _jobHistory,

    // Constants
    DATABASES,
    PROGRAMS,
  };

})();
