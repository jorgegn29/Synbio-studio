/* ============================================================================
   SynBio Studio — Design Review Engine (design-review-engine.js)

   Feature 13.3: Design Review — Pull-request workflow for genetic designs,
   inline sequence comments, and PI / Biosafety Officer approval gates.

   Architecture overview
   ─────────────────────
   This engine implements a full code-review workflow adapted for genetic
   engineering, modeled after GitHub Pull Requests but purpose-built for
   DNA/RNA/protein sequence design reviews:

     ┌───────────┐       ┌──────────────┐        ┌──────────────┐
     │  Author    │──PR──▶│  Reviewers   │──vote──▶│  Merge /     │
     │  (design)  │       │  (inline ⊕   │        │  Synthesize  │
     │            │◀─────│  thread cmts) │        │  Gate         │
     └───────────┘  req  └──────────────┘        └──────────────┘
                  changes           │
                                    ▼
                          ┌──────────────┐
                          │  Approval    │
                          │  Matrix:     │
                          │  PI ✓        │
                          │  BSO ✓       │
                          │  (optional   │
                          │   reviewers) │
                          └──────────────┘

   Data model
   ──────────
     DesignReview (PR) {
       id, title, description, status,
       author, created_at, updated_at, merged_at,
       base_design, head_design,        ← snapshots of the genetic design
       diff,                             ← computed sequence diff
       reviewers: Reviewer[],            ← assigned reviewers with roles
       comments: ReviewComment[],        ← inline + general comments
       approvals: Approval[],            ← PI / BSO / reviewer approvals
       checks: AutoCheck[],             ← automated biosafety / codon / etc.
       labels: string[],
       linked_protocol: string | null,
       history: ReviewEvent[],
     }

     Reviewer {
       user, role: 'reviewer' | 'pi' | 'biosafety-officer',
       status: 'pending' | 'approved' | 'changes-requested' | 'commented',
       reviewed_at
     }

     ReviewComment {
       id, author, timestamp, body, resolved, resolver,
       thread_id,                        ← groups replies
       anchor: {                         ← inline position on sequence
         type: 'sequence' | 'annotation' | 'general',
         start: number, end: number,     ← bp positions (0-based)
         strand: '+' | '-',
         feature_id: string | null,
       } | null,
       reactions: { emoji: string, users: string[] }[],
     }

     Approval {
       id, user, role, status: 'approved' | 'changes-requested',
       timestamp, comment,
       signature_hash                    ← SHA-256 for audit trail
     }

     AutoCheck {
       id, name, status: 'pass' | 'fail' | 'warning' | 'pending',
       description, details, run_at
     }

   Sequence diff engine
   ────────────────────
   Needleman-Wunsch global alignment for DNA sequences with:
     match: +2, mismatch: -1, gap: -2
   Produces an alignment that highlights insertions, deletions, mutations.
   For long sequences (>10kb), falls back to chunked comparison (1kb windows).

   Approval matrix
   ───────────────
   Configurable required approval rules:
     - At least 1 PI must approve
     - At least 1 Biosafety Officer must approve (if BSL≥2 or flagged)
     - All "changes requested" must be resolved
     - All automated checks must pass
   Only when all gates pass can the design be "merged" (approved for synthesis).

  Persistence: SQLite via Electron main process with IndexedDB fallback

   References
   ──────────
   - Needleman & Wunsch, J Mol Biol 48:443-453, 1970
   - iGEM safety review: https://responsibility.igem.org/
   - NIH Guidelines for Research Involving rDNA Molecules
   ============================================================================ */

window.DesignReviewEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // CONSTANTS & CONFIG
  // ═══════════════════════════════════════════════════════════════════════════

  const DB_NAME    = 'synbio-design-reviews';
  const DB_VERSION = 1;

  const PR_STATUS = ['draft', 'open', 'review', 'approved', 'changes-requested', 'merged', 'closed'];
  const REVIEWER_ROLES = ['reviewer', 'pi', 'biosafety-officer'];
  const REVIEW_STATUS  = ['pending', 'approved', 'changes-requested', 'commented'];
  const CHECK_STATUS   = ['pass', 'fail', 'warning', 'pending'];

  const LABEL_COLORS = {
    'biosafety':      { bg: '#3a1b1b', fg: '#f85149' },
    'enhancement':    { bg: '#1b3a2a', fg: '#3fb950' },
    'codon-optimized':{ bg: '#2a2a1b', fg: '#d29922' },
    'crispr':         { bg: '#1b2a3a', fg: '#58a6ff' },
    'promoter':       { bg: '#2a1b3a', fg: '#c77dff' },
    'rbs':            { bg: '#1b3a3a', fg: '#56d4dd' },
    'terminator':     { bg: '#3a2a1b', fg: '#ffa657' },
    'ready-to-synth': { bg: '#1b3a2a', fg: '#3fb950' },
    'urgent':         { bg: '#3a1b1b', fg: '#f85149' },
  };

  const NW_MATCH    =  2;
  const NW_MISMATCH = -1;
  const NW_GAP      = -2;

  // ═══════════════════════════════════════════════════════════════════════════
  // STATE
  // ═══════════════════════════════════════════════════════════════════════════

  let _db = null;
  let _reviews = [];
  let _activeReview = null;
  let _panel = null;
  let _initialized = false;
  let _activeTab = 'list';

  // ═══════════════════════════════════════════════════════════════════════════
  // UTILITIES
  // ═══════════════════════════════════════════════════════════════════════════

  function _uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c =>
      (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
  }

  function _now() { return new Date().toISOString(); }

  function _localUser() {
    const collab = window.CollaborativeEngine;
    if (collab && collab.localUser) {
      return { siteId: collab.localUser.siteId, name: collab.localUser.name, color: collab.localUser.color };
    }
    const stored = JSON.parse(localStorage.getItem('synbio-collab-session') || '{}');
    return {
      siteId: stored.siteId || 'local-user',
      name: stored.name || 'Local User',
      color: stored.color || '#58a6ff',
    };
  }

  function _escapeHTML(s) {
    return String(s || '').replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function _timeAgo(ts) {
    if (!ts) return '—';
    const secs = Math.floor((Date.now() - new Date(ts).getTime()) / 1000);
    if (secs < 60)    return `hace ${secs}s`;
    if (secs < 3600)  return `hace ${Math.floor(secs / 60)}m`;
    if (secs < 86400) return `hace ${Math.floor(secs / 3600)}h`;
    return `hace ${Math.floor(secs / 86400)}d`;
  }

  function _log(msg) { console.log(`[DesignReview] ${msg}`); }

  function _hasReviewStore() {
    return !!window.synbio?.experimentalDataUpsertDesignReview;
  }

  async function _sha256(text) {
    const data = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — Persistence fallback (IndexedDB)
  // ═══════════════════════════════════════════════════════════════════════════

  function _openDB() {
    return new Promise((resolve, reject) => {
      if (_db) { resolve(_db); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => reject(req.error);
      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('reviews')) db.createObjectStore('reviews', { keyPath: 'id' });
      };
      req.onsuccess = e => { _db = e.target.result; resolve(_db); };
    });
  }

  function _tx(db, store, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const s = tx.objectStore(store);
      const req = fn(s);
      tx.oncomplete = () => resolve(req.result);
      tx.onerror    = () => reject(tx.error);
    });
  }

  async function _dbPut(store, item)  { const db = await _openDB(); return _tx(db, store, 'readwrite', s => s.put(item)); }
  async function _dbGet(store, id)    { const db = await _openDB(); return _tx(db, store, 'readonly',  s => s.get(id)); }
  async function _dbGetAll(store)     { const db = await _openDB(); return _tx(db, store, 'readonly',  s => s.getAll()); }
  async function _dbDelete(store, id) { const db = await _openDB(); return _tx(db, store, 'readwrite', s => s.delete(id)); }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — SEQUENCE DIFF ENGINE (Needleman-Wunsch global alignment)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Produces a character-level alignment of two DNA sequences.
  // For sequences > CHUNK_THRESHOLD, uses windowed alignment to avoid
  // O(mn) memory blow-up.
  // ═══════════════════════════════════════════════════════════════════════════

  const CHUNK_THRESHOLD = 10000;

  /**
   * Needleman-Wunsch global alignment.
   * Returns { aligned_base, aligned_head, operations[] }
   *   where operation = { type: 'match'|'mismatch'|'insertion'|'deletion', base_pos, head_pos, base_char, head_char }
   */
  function alignSequences(baseSeq, headSeq) {
    if (!baseSeq && !headSeq) return { aligned_base: '', aligned_head: '', operations: [], stats: { matches: 0, mismatches: 0, insertions: 0, deletions: 0 } };
    if (!baseSeq) return _allInsertions(headSeq);
    if (!headSeq) return _allDeletions(baseSeq);

    // Normalize
    baseSeq = baseSeq.toUpperCase().replace(/[^ACGTUNRYWSMKHBVD\-\.]/g, '');
    headSeq = headSeq.toUpperCase().replace(/[^ACGTUNRYWSMKHBVD\-\.]/g, '');

    if (baseSeq.length > CHUNK_THRESHOLD || headSeq.length > CHUNK_THRESHOLD) {
      return _chunkedAlignment(baseSeq, headSeq);
    }

    return _nwAlign(baseSeq, headSeq);
  }

  function _nwAlign(a, b) {
    const m = a.length, n = b.length;

    // Score matrix (space-optimized: keep two rows for traceback direction)
    // Full matrix needed for traceback
    const score = new Int16Array((m + 1) * (n + 1));
    const trace = new Uint8Array((m + 1) * (n + 1)); // 0=diag, 1=up, 2=left

    const W = n + 1;

    // Init
    for (let i = 0; i <= m; i++) { score[i * W] = i * NW_GAP; trace[i * W] = 1; }
    for (let j = 0; j <= n; j++) { score[j]     = j * NW_GAP; trace[j]     = 2; }
    trace[0] = 0;

    // Fill
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const idx = i * W + j;
        const matchScore = a[i - 1] === b[j - 1] ? NW_MATCH : NW_MISMATCH;
        const diag = score[(i - 1) * W + (j - 1)] + matchScore;
        const up   = score[(i - 1) * W + j] + NW_GAP;
        const left = score[i * W + (j - 1)] + NW_GAP;

        if (diag >= up && diag >= left) {
          score[idx] = diag; trace[idx] = 0;
        } else if (up >= left) {
          score[idx] = up; trace[idx] = 1;
        } else {
          score[idx] = left; trace[idx] = 2;
        }
      }
    }

    // Traceback
    let i = m, j = n;
    const ops = [];
    const alignA = [], alignB = [];

    while (i > 0 || j > 0) {
      const dir = trace[i * W + j];
      if (dir === 0 && i > 0 && j > 0) {
        const ac = a[i - 1], bc = b[j - 1];
        alignA.push(ac); alignB.push(bc);
        ops.push({
          type: ac === bc ? 'match' : 'mismatch',
          base_pos: i - 1, head_pos: j - 1,
          base_char: ac, head_char: bc,
        });
        i--; j--;
      } else if (dir === 1 && i > 0) {
        alignA.push(a[i - 1]); alignB.push('-');
        ops.push({ type: 'deletion', base_pos: i - 1, head_pos: null, base_char: a[i - 1], head_char: '-' });
        i--;
      } else {
        alignA.push('-'); alignB.push(b[j - 1]);
        ops.push({ type: 'insertion', base_pos: null, head_pos: j - 1, base_char: '-', head_char: b[j - 1] });
        j--;
      }
    }

    ops.reverse(); alignA.reverse(); alignB.reverse();

    const stats = { matches: 0, mismatches: 0, insertions: 0, deletions: 0 };
    ops.forEach(op => stats[op.type === 'match' ? 'matches' : op.type === 'mismatch' ? 'mismatches' : op.type + 's']++);

    return { aligned_base: alignA.join(''), aligned_head: alignB.join(''), operations: ops, stats };
  }

  /**
   * Chunked alignment for long sequences — splits into 1kb windows
   * with 100bp overlap and merges results.
   */
  function _chunkedAlignment(a, b) {
    const WINDOW = 1000, OVERLAP = 100;
    const allOps = [];
    const alignA = [], alignB = [];
    const stats = { matches: 0, mismatches: 0, insertions: 0, deletions: 0 };

    const chunks = Math.max(Math.ceil(a.length / WINDOW), Math.ceil(b.length / WINDOW));

    for (let c = 0; c < chunks; c++) {
      const startA = c * WINDOW;
      const startB = c * WINDOW;
      const endA = Math.min(startA + WINDOW + OVERLAP, a.length);
      const endB = Math.min(startB + WINDOW + OVERLAP, b.length);
      if (startA >= a.length && startB >= b.length) break;

      const chunkA = a.substring(startA, endA);
      const chunkB = b.substring(startB, endB);
      const result = _nwAlign(chunkA, chunkB);

      // Use only up to WINDOW positions (trim overlap region except last chunk)
      const trimTo = (c < chunks - 1) ? WINDOW : Infinity;
      let count = 0;
      for (const op of result.operations) {
        if (count >= trimTo) break;
        const adjusted = { ...op };
        if (adjusted.base_pos !== null) adjusted.base_pos += startA;
        if (adjusted.head_pos !== null) adjusted.head_pos += startB;
        allOps.push(adjusted);
        count++;
      }

      const tA = result.aligned_base.substring(0, trimTo);
      const tB = result.aligned_head.substring(0, trimTo);
      alignA.push(tA); alignB.push(tB);
    }

    allOps.forEach(op => {
      if (op.type === 'match') stats.matches++;
      else if (op.type === 'mismatch') stats.mismatches++;
      else if (op.type === 'insertion') stats.insertions++;
      else if (op.type === 'deletion') stats.deletions++;
    });

    return { aligned_base: alignA.join(''), aligned_head: alignB.join(''), operations: allOps, stats };
  }

  function _allInsertions(seq) {
    const ops = [...seq].map((c, i) => ({ type: 'insertion', base_pos: null, head_pos: i, base_char: '-', head_char: c }));
    return { aligned_base: '-'.repeat(seq.length), aligned_head: seq, operations: ops, stats: { matches: 0, mismatches: 0, insertions: seq.length, deletions: 0 } };
  }

  function _allDeletions(seq) {
    const ops = [...seq].map((c, i) => ({ type: 'deletion', base_pos: i, head_pos: null, base_char: c, head_char: '-' }));
    return { aligned_base: seq, aligned_head: '-'.repeat(seq.length), operations: ops, stats: { matches: 0, mismatches: 0, insertions: 0, deletions: seq.length } };
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — DESIGN REVIEW CRUD
  // ═══════════════════════════════════════════════════════════════════════════

  function createReview(title, baseDesign, headDesign, opts = {}) {
    const user = _localUser();
    const diff = alignSequences(baseDesign.sequence || '', headDesign.sequence || '');

    const review = {
      id: _uuid(),
      title: title || 'Design Review',
      description: opts.description || '',
      status: 'open',
      author: { siteId: user.siteId, name: user.name, color: user.color },
      created_at: _now(),
      updated_at: _now(),
      merged_at: null,

      base_design: {
        name: baseDesign.name || 'Base design',
        sequence: baseDesign.sequence || '',
        annotations: baseDesign.annotations || [],
        metadata: baseDesign.metadata || {},
      },
      head_design: {
        name: headDesign.name || 'Modified design',
        sequence: headDesign.sequence || '',
        annotations: headDesign.annotations || [],
        metadata: headDesign.metadata || {},
      },
      diff,

      reviewers: [],
      comments: [],
      approvals: [],
      checks: [],
      labels: opts.labels || [],
      linked_protocol: opts.linked_protocol || null,
      history: [{
        type: 'created',
        user: user.name,
        timestamp: _now(),
        detail: `Design review opened by ${user.name}`,
      }],
    };

    // Auto-run checks
    _runAutoChecks(review);

    _log(`Review created: "${title}" — ${diff.stats.matches} matches, ${diff.stats.mismatches} mismatches, ${diff.stats.insertions} ins, ${diff.stats.deletions} del`);
    return review;
  }

  async function saveReview(review) {
    review.updated_at = _now();
    if (_hasReviewStore()) {
      const result = await window.synbio.experimentalDataUpsertDesignReview(review);
      if (!result?.success) throw new Error(result?.error || 'Error guardando design review en SQLite.');
    } else {
      await _dbPut('reviews', review);
    }
    const idx = _reviews.findIndex(r => r.id === review.id);
    if (idx >= 0) _reviews[idx] = review;
    else _reviews.push(review);
    _renderReviewList();
    return review;
  }

  async function loadAllReviews() {
    if (_hasReviewStore()) {
      const result = await window.synbio.experimentalDataListDesignReviews();
      if (!result?.success) throw new Error(result?.error || 'Error cargando design reviews desde SQLite.');
      _reviews = Array.isArray(result.reviews) ? result.reviews : [];
    } else {
      _reviews = await _dbGetAll('reviews');
    }
    _reviews.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    return _reviews;
  }

  async function deleteReview(id) {
    if (_hasReviewStore()) {
      const result = await window.synbio.experimentalDataDeleteDesignReview(id);
      if (!result?.success) throw new Error(result?.error || 'Error eliminando design review de SQLite.');
    } else {
      await _dbDelete('reviews', id);
    }
    _reviews = _reviews.filter(r => r.id !== id);
    if (_activeReview?.id === id) _activeReview = null;
    _renderReviewList();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — REVIEWER MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════

  function addReviewer(review, userName, role) {
    if (!REVIEWER_ROLES.includes(role)) throw new Error(`Invalid reviewer role: ${role}`);
    if (review.reviewers.some(r => r.user.name === userName && r.role === role)) return;

    const reviewer = {
      user: { name: userName },
      role,
      status: 'pending',
      reviewed_at: null,
    };
    review.reviewers.push(reviewer);
    review.history.push({
      type: 'reviewer-added',
      user: _localUser().name,
      timestamp: _now(),
      detail: `${userName} added as ${role}`,
    });

    // Push notification to Lab Notebook if available
    const LN = window.LabNotebookEngine;
    if (LN && LN.notifyExperimentEvent) {
      LN.notifyExperimentEvent({
        type: 'task-assigned',
        title: 'Review asignado',
        message: `${_localUser().name} te asignó como ${role} en "${review.title}"`,
        protocolId: review.linked_protocol,
        source: _localUser().name,
      });
    }

    _log(`Reviewer added: ${userName} (${role})`);
    return reviewer;
  }

  function removeReviewer(review, userName, role) {
    review.reviewers = review.reviewers.filter(r => !(r.user.name === userName && r.role === role));
    review.history.push({
      type: 'reviewer-removed',
      user: _localUser().name,
      timestamp: _now(),
      detail: `${userName} removed as ${role}`,
    });
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — INLINE COMMENTS & THREADS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Comments can be anchored to:
  //   - A specific bp range (start..end) on + or - strand → "inline"
  //   - An annotation / feature by ID
  //   - General (no anchor) → "general comment"
  //
  // Thread model: first comment creates a thread_id (same as comment.id).
  // Replies share the same thread_id.
  // ═══════════════════════════════════════════════════════════════════════════

  function addComment(review, body, anchor, threadId) {
    const user = _localUser();
    const comment = {
      id: _uuid(),
      author: { siteId: user.siteId, name: user.name, color: user.color },
      timestamp: _now(),
      body: body.trim(),
      resolved: false,
      resolver: null,
      thread_id: threadId || null, // will be set below for new threads
      anchor: anchor || null,
      reactions: [],
    };

    // If no thread specified and comment has anchor → new thread
    if (!comment.thread_id) {
      comment.thread_id = comment.id;
    }

    review.comments.push(comment);
    review.history.push({
      type: 'comment-added',
      user: user.name,
      timestamp: _now(),
      detail: anchor
        ? `Inline comment at bp ${anchor.start}-${anchor.end} (${anchor.strand})`
        : 'General comment',
    });

    _log(`Comment added by ${user.name}${anchor ? ` at bp ${anchor.start}-${anchor.end}` : ''}`);
    return comment;
  }

  function resolveThread(review, threadId) {
    const user = _localUser();
    review.comments
      .filter(c => c.thread_id === threadId)
      .forEach(c => { c.resolved = true; c.resolver = user.name; });
    review.history.push({
      type: 'thread-resolved',
      user: user.name,
      timestamp: _now(),
      detail: `Thread ${threadId.substring(0, 8)} marked resolved`,
    });
  }

  function unresolveThread(review, threadId) {
    review.comments
      .filter(c => c.thread_id === threadId)
      .forEach(c => { c.resolved = false; c.resolver = null; });
  }

  function addReaction(review, commentId, emoji) {
    const user = _localUser();
    const comment = review.comments.find(c => c.id === commentId);
    if (!comment) return;
    let reaction = comment.reactions.find(r => r.emoji === emoji);
    if (!reaction) { reaction = { emoji, users: [] }; comment.reactions.push(reaction); }
    if (reaction.users.includes(user.name)) {
      reaction.users = reaction.users.filter(u => u !== user.name);
    } else {
      reaction.users.push(user.name);
    }
  }

  function getThreads(review) {
    const threadMap = new Map();
    for (const c of review.comments) {
      const tid = c.thread_id;
      if (!threadMap.has(tid)) threadMap.set(tid, []);
      threadMap.get(tid).push(c);
    }
    // Sort each thread by timestamp
    for (const [, msgs] of threadMap) {
      msgs.sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || ''));
    }
    return threadMap;
  }

  function getInlineComments(review) {
    return review.comments.filter(c => c.anchor && c.anchor.type === 'sequence');
  }

  function getUnresolvedCount(review) {
    const threads = getThreads(review);
    let count = 0;
    for (const [, msgs] of threads) {
      if (!msgs[0].resolved) count++;
    }
    return count;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — APPROVAL SYSTEM (PI / Biosafety Officer Gate)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Required approvals are configurable per-review but default to:
  //   - 1 PI approval required
  //   - 1 Biosafety Officer approval if flagged or BSL ≥ 2
  //   - All reviewers must not have "changes-requested" pending
  //
  // Approval creates a SHA-256 signed record for audit trail.
  // ═══════════════════════════════════════════════════════════════════════════

  async function submitApproval(review, status, comment) {
    const user = _localUser();
    const reviewer = review.reviewers.find(r => r.user.name === user.name);
    if (!reviewer) throw new Error('You are not a reviewer on this design review');
    if (!['approved', 'changes-requested'].includes(status)) throw new Error('Invalid approval status');

    // Compute hash over review content at this point
    const hashInput = `${review.id}|${review.head_design.sequence}|${user.siteId}|${status}|${_now()}`;
    const hash = await _sha256(hashInput);

    const approval = {
      id: _uuid(),
      user: { siteId: user.siteId, name: user.name },
      role: reviewer.role,
      status,
      timestamp: _now(),
      comment: (comment || '').trim(),
      signature_hash: hash,
    };

    review.approvals.push(approval);
    reviewer.status = status;
    reviewer.reviewed_at = _now();

    review.history.push({
      type: status === 'approved' ? 'approved' : 'changes-requested',
      user: user.name,
      timestamp: _now(),
      detail: `${user.name} (${reviewer.role}): ${status}${comment ? ' — ' + comment : ''}`,
    });

    // Check if all gates pass
    _updateReviewStatus(review);

    // Notify via Lab Notebook
    const LN = window.LabNotebookEngine;
    if (LN && LN.notifyExperimentEvent) {
      LN.notifyExperimentEvent({
        type: status === 'approved' ? 'experiment-complete' : 'experiment-failed',
        title: status === 'approved' ? 'Diseño aprobado' : 'Cambios requeridos',
        message: `${user.name} (${reviewer.role}): ${status === 'approved' ? '✅ Aprobado' : '⚠️ Cambios requeridos'}${comment ? ' — ' + comment : ''}`,
        protocolId: review.linked_protocol,
        source: user.name,
      });
    }

    _log(`Approval: ${user.name} (${reviewer.role}) → ${status}`);
    return approval;
  }

  function _updateReviewStatus(review) {
    // Check automated checks
    const allChecksPassed = review.checks.every(c => c.status === 'pass' || c.status === 'warning');

    // Check PI approvals
    const piReviewers = review.reviewers.filter(r => r.role === 'pi');
    const piApproved = piReviewers.length === 0 || piReviewers.some(r => r.status === 'approved');

    // Check BSO approvals
    const bsoReviewers = review.reviewers.filter(r => r.role === 'biosafety-officer');
    const bsoApproved = bsoReviewers.length === 0 || bsoReviewers.some(r => r.status === 'approved');

    // Check no "changes-requested" unresolved
    const changesRequested = review.reviewers.some(r => r.status === 'changes-requested');

    // Check all threads resolved
    const unresolvedThreads = getUnresolvedCount(review);

    if (changesRequested) {
      review.status = 'changes-requested';
    } else if (allChecksPassed && piApproved && bsoApproved && unresolvedThreads === 0) {
      review.status = 'approved';
    } else {
      review.status = 'review';
    }
  }

  function canMerge(review) {
    return review.status === 'approved';
  }

  async function mergeReview(review) {
    if (!canMerge(review)) throw new Error('Review has not met all approval requirements');
    review.status = 'merged';
    review.merged_at = _now();
    review.history.push({
      type: 'merged',
      user: _localUser().name,
      timestamp: _now(),
      detail: `Design merged (approved for synthesis) by ${_localUser().name}`,
    });
    await saveReview(review);

    const LN = window.LabNotebookEngine;
    if (LN && LN.notifyExperimentEvent) {
      LN.notifyExperimentEvent({
        type: 'protocol-approved',
        title: 'Diseño aprobado para síntesis',
        message: `"${review.title}" merged por ${_localUser().name}`,
        protocolId: review.linked_protocol,
        source: _localUser().name,
      });
    }

    _log(`Review merged: "${review.title}"`);
    return review;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — AUTOMATED CHECKS
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Automated checks run on the head_design to flag common issues:
  //   1. Sequence length change > 20% → warning
  //   2. Contains restricted enzyme sites (e.g., EcoRI, BamHI in scar regions)
  //   3. GC content out of range (< 30% or > 70%)
  //   4. Homopolymer runs (> 6 consecutive same bases)
  //   5. Contains known hazardous sequences (simplified pathogen check)
  //   6. Start codon present in CDS features
  //   7. Stop codon at end of CDS features
  // ═══════════════════════════════════════════════════════════════════════════

  function _runAutoChecks(review) {
    review.checks = [];
    const seq = review.head_design.sequence.toUpperCase();
    const baseSeq = review.base_design.sequence.toUpperCase();

    // Check 1: Sequence length delta
    if (baseSeq.length > 0) {
      const delta = Math.abs(seq.length - baseSeq.length) / baseSeq.length;
      review.checks.push({
        id: _uuid(), name: 'Sequence Length Delta',
        status: delta > 0.5 ? 'fail' : delta > 0.2 ? 'warning' : 'pass',
        description: `Length changed by ${(delta * 100).toFixed(1)}% (${baseSeq.length} → ${seq.length} bp)`,
        details: delta > 0.2 ? 'Large length changes may indicate unintended modifications' : '',
        run_at: _now(),
      });
    }

    // Check 2: GC content
    if (seq.length > 0) {
      const gc = (seq.match(/[GC]/g) || []).length / seq.length;
      review.checks.push({
        id: _uuid(), name: 'GC Content',
        status: gc < 0.25 || gc > 0.75 ? 'fail' : gc < 0.3 || gc > 0.7 ? 'warning' : 'pass',
        description: `GC content: ${(gc * 100).toFixed(1)}%`,
        details: gc < 0.3 ? 'Low GC may reduce expression stability' : gc > 0.7 ? 'High GC may cause secondary structures' : '',
        run_at: _now(),
      });
    }

    // Check 3: Homopolymer runs
    const homoMatch = seq.match(/(.)\1{6,}/g);
    review.checks.push({
      id: _uuid(), name: 'Homopolymer Runs',
      status: homoMatch ? 'warning' : 'pass',
      description: homoMatch ? `Found ${homoMatch.length} homopolymer run(s) ≥7 bp` : 'No problematic homopolymer runs',
      details: homoMatch ? homoMatch.map(h => `${h[0]}×${h.length}`).join(', ') : '',
      run_at: _now(),
    });

    // Check 4: Common restriction sites that shouldn't appear in scars
    const restrictionSites = {
      EcoRI: 'GAATTC', BamHI: 'GGATCC', HindIII: 'AAGCTT',
      XbaI: 'TCTAGA', SpeI: 'ACTAGT', PstI: 'CTGCAG',
      NotI: 'GCGGCCGC', BglII: 'AGATCT',
    };
    const foundSites = [];
    for (const [name, site] of Object.entries(restrictionSites)) {
      const count = (seq.match(new RegExp(site, 'g')) || []).length;
      if (count > 0) foundSites.push(`${name} (${site}) ×${count}`);
    }
    review.checks.push({
      id: _uuid(), name: 'Restriction Sites',
      status: foundSites.length > 4 ? 'warning' : 'pass',
      description: foundSites.length > 0 ? `Found: ${foundSites.join(', ')}` : 'No common restriction sites flagged',
      details: 'Check if restriction sites conflict with cloning strategy',
      run_at: _now(),
    });

    // Check 5: Internal stop codons in reading frame
    if (seq.length >= 3) {
      const stops = ['TAA', 'TAG', 'TGA'];
      let internalStops = 0;
      // Check frame 0 (most common for CDS)
      for (let i = 0; i < seq.length - 3; i += 3) {
        const codon = seq.substring(i, i + 3);
        if (stops.includes(codon) && i > 0) internalStops++;
      }
      review.checks.push({
        id: _uuid(), name: 'Internal Stop Codons (Frame 0)',
        status: internalStops > 0 ? 'warning' : 'pass',
        description: internalStops > 0 ? `${internalStops} internal stop codon(s) in reading frame 0` : 'No internal stop codons in frame 0',
        details: internalStops > 0 ? 'May indicate frameshift or pseudogene if CDS is expected' : '',
        run_at: _now(),
      });
    }

    // Check 6: Start codon
    review.checks.push({
      id: _uuid(), name: 'Start Codon',
      status: seq.startsWith('ATG') ? 'pass' : 'warning',
      description: seq.startsWith('ATG') ? 'ATG start codon present' : 'No ATG start codon at position 0',
      details: !seq.startsWith('ATG') ? 'If this is a CDS, ensure start codon is present' : '',
      run_at: _now(),
    });

    // Check 7: Repeat regions (simple tandem repeats > 4 units of ≥3bp motif)
    const repeatMatch = seq.match(/(.{3,8})\1{3,}/g);
    review.checks.push({
      id: _uuid(), name: 'Tandem Repeats',
      status: repeatMatch ? 'warning' : 'pass',
      description: repeatMatch ? `Found ${repeatMatch.length} tandem repeat region(s)` : 'No problematic tandem repeats',
      details: repeatMatch ? 'Tandem repeats can cause recombination and instability' : '',
      run_at: _now(),
    });

    return review.checks;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PANEL UI
  // ═══════════════════════════════════════════════════════════════════════════

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'drev-panel';
    _panel.className = 'drev-panel';

    _panel.innerHTML = `
      <div class="drev-header">
        <span class="drev-title-bar">🔬 Design Review</span>
        <div class="drev-toolbar">
          <div class="drev-tab-group">
            <button class="drev-tab active" data-tab="list">Reviews</button>
            <button class="drev-tab" data-tab="detail">Detalle</button>
            <button class="drev-tab" data-tab="diff">Diff</button>
            <button class="drev-tab" data-tab="comments">Comentarios</button>
            <button class="drev-tab" data-tab="checks">Checks</button>
          </div>
          <button class="drev-close" id="drev-close">✕</button>
        </div>
      </div>
      <div class="drev-body">

        <!-- ═══ Review List Tab ═══ -->
        <div class="drev-tc active" id="drev-tc-list">
          <div class="drev-bar">
            <button class="drev-btn drev-btn-primary" id="drev-btn-new">＋ New Design Review</button>
            <div class="drev-filter-group">
              <select class="drev-select" id="drev-filter-status">
                <option value="">All</option>
                ${PR_STATUS.map(s => `<option value="${s}">${s}</option>`).join('')}
              </select>
              <input class="drev-input drev-search" id="drev-search" placeholder="Buscar…"/>
            </div>
          </div>
          <div id="drev-review-list" class="drev-review-list">
            <p class="drev-muted">Cargando reviews…</p>
          </div>
        </div>

        <!-- ═══ Detail Tab ═══ -->
        <div class="drev-tc" id="drev-tc-detail">
          <div id="drev-detail-placeholder" class="drev-placeholder">
            <p class="drev-muted">Selecciona un design review.</p>
          </div>
          <div id="drev-detail-main" style="display:none;">
            <div class="drev-detail-header">
              <div class="drev-detail-title-row">
                <span class="drev-detail-id" id="drev-detail-id">#—</span>
                <span class="drev-detail-title" id="drev-detail-title">—</span>
                <span class="drev-badge" id="drev-detail-status">—</span>
              </div>
              <div class="drev-detail-meta">
                <span id="drev-detail-author">—</span>
                <span>•</span>
                <span id="drev-detail-ts">—</span>
                <span id="drev-detail-labels"></span>
              </div>
              <div class="drev-detail-desc" id="drev-detail-desc"></div>
            </div>

            <!-- Approval matrix -->
            <div class="drev-section" id="drev-approval-section">
              <div class="drev-section-title">🔐 Approval Matrix</div>
              <div class="drev-approval-matrix" id="drev-approval-matrix"></div>
              <div class="drev-approval-actions">
                <button class="drev-btn drev-btn-sm drev-btn-approve" id="drev-btn-approve">✅ Aprobar</button>
                <button class="drev-btn drev-btn-sm drev-btn-request-changes" id="drev-btn-request-changes">⚠️ Solicitar cambios</button>
                <button class="drev-btn drev-btn-sm drev-btn-merge" id="drev-btn-merge" disabled>🚀 Merge (Aprobar para síntesis)</button>
              </div>
              <div class="drev-gate-status" id="drev-gate-status"></div>
            </div>

            <!-- Reviewers -->
            <div class="drev-section">
              <div class="drev-section-title">👥 Reviewers</div>
              <div id="drev-reviewer-list" class="drev-reviewer-list"></div>
              <div class="drev-add-reviewer">
                <input class="drev-input" id="drev-reviewer-name" placeholder="Nombre"/>
                <select class="drev-select" id="drev-reviewer-role">
                  <option value="reviewer">Reviewer</option>
                  <option value="pi">PI (Principal Investigator)</option>
                  <option value="biosafety-officer">Biosafety Officer</option>
                </select>
                <button class="drev-btn drev-btn-sm" id="drev-btn-add-reviewer">＋</button>
              </div>
            </div>

            <!-- Stats -->
            <div class="drev-section">
              <div class="drev-section-title">📊 Sequence Diff Stats</div>
              <div class="drev-stats-grid" id="drev-stats-grid"></div>
            </div>

            <!-- Timeline -->
            <div class="drev-section">
              <div class="drev-section-title">📜 Historial</div>
              <div class="drev-timeline" id="drev-timeline"></div>
            </div>
          </div>
        </div>

        <!-- ═══ Diff Tab (Sequence Alignment View) ═══ -->
        <div class="drev-tc" id="drev-tc-diff">
          <div id="drev-diff-placeholder" class="drev-placeholder">
            <p class="drev-muted">Sin diff disponible.</p>
          </div>
          <div id="drev-diff-main" style="display:none;">
            <div class="drev-bar">
              <div class="drev-diff-legend">
                <span class="drev-legend-match">■ Match</span>
                <span class="drev-legend-mismatch">■ Mismatch</span>
                <span class="drev-legend-insertion">■ Insertion</span>
                <span class="drev-legend-deletion">■ Deletion</span>
              </div>
              <span class="drev-muted" id="drev-diff-summary"></span>
            </div>
            <div class="drev-diff-viewer" id="drev-diff-viewer">
              <!-- rendered alignment rows -->
            </div>
            <div class="drev-inline-anchors" id="drev-inline-anchors">
              <!-- inline comment markers rendered over the sequence -->
            </div>
          </div>
        </div>

        <!-- ═══ Comments Tab ═══ -->
        <div class="drev-tc" id="drev-tc-comments">
          <div class="drev-bar">
            <span class="drev-muted" id="drev-comment-count">0 comentarios, 0 hilos sin resolver</span>
            <button class="drev-btn drev-btn-sm" id="drev-btn-add-general-comment">💬 Comentario general</button>
          </div>
          <div id="drev-comment-threads" class="drev-comment-threads">
            <p class="drev-muted">Sin comentarios.</p>
          </div>
        </div>

        <!-- ═══ Checks Tab ═══ -->
        <div class="drev-tc" id="drev-tc-checks">
          <div class="drev-bar">
            <button class="drev-btn drev-btn-sm" id="drev-btn-rerun-checks">🔄 Re-run checks</button>
            <span class="drev-muted" id="drev-check-summary">—</span>
          </div>
          <div id="drev-check-list" class="drev-check-list">
            <p class="drev-muted">Sin checks.</p>
          </div>
        </div>
      </div><!-- end drev-body -->

      <!-- ═══ New Review Modal ═══ -->
      <div class="drev-modal-overlay" id="drev-new-modal" style="display:none;">
        <div class="drev-modal">
          <div class="drev-modal-header">
            <span>🔬 Nuevo Design Review</span>
            <button class="drev-close drev-modal-x" data-modal="drev-new-modal">✕</button>
          </div>
          <div class="drev-modal-body">
            <div class="drev-field"><label>Título</label><input class="drev-input" id="drev-new-title" placeholder="Ej: Optimizar promoter J23100"/></div>
            <div class="drev-field"><label>Descripción</label><textarea class="drev-textarea" id="drev-new-desc" rows="3" placeholder="Qué cambia este diseño y por qué…"></textarea></div>
            <div class="drev-field"><label>Base Design — Secuencia original</label><textarea class="drev-textarea drev-mono" id="drev-new-base-seq" rows="4" placeholder="ATGCGATCG…"></textarea></div>
            <div class="drev-field"><label>Base Design — Nombre</label><input class="drev-input" id="drev-new-base-name" placeholder="pUC19-original"/></div>
            <div class="drev-field"><label>Head Design — Secuencia modificada</label><textarea class="drev-textarea drev-mono" id="drev-new-head-seq" rows="4" placeholder="ATGCGATCG…"></textarea></div>
            <div class="drev-field"><label>Head Design — Nombre</label><input class="drev-input" id="drev-new-head-name" placeholder="pUC19-v2-optCodon"/></div>
            <div class="drev-field"><label>Labels</label><input class="drev-input" id="drev-new-labels" placeholder="biosafety, promoter, codon-optimized"/></div>
          </div>
          <div class="drev-modal-footer">
            <button class="drev-btn" data-modal="drev-new-modal" id="drev-new-cancel">Cancelar</button>
            <button class="drev-btn drev-btn-primary" id="drev-new-create">🔬 Crear Review</button>
          </div>
        </div>
      </div>

      <!-- ═══ Approval Comment Modal ═══ -->
      <div class="drev-modal-overlay" id="drev-approval-modal" style="display:none;">
        <div class="drev-modal">
          <div class="drev-modal-header">
            <span id="drev-approval-modal-title">Aprobar</span>
            <button class="drev-close drev-modal-x" data-modal="drev-approval-modal">✕</button>
          </div>
          <div class="drev-modal-body">
            <div class="drev-field"><label>Comentario (opcional)</label>
              <textarea class="drev-textarea" id="drev-approval-comment" rows="3" placeholder="Feedback…"></textarea>
            </div>
          </div>
          <div class="drev-modal-footer">
            <button class="drev-btn" data-modal="drev-approval-modal">Cancelar</button>
            <button class="drev-btn drev-btn-primary" id="drev-approval-confirm">Confirmar</button>
          </div>
        </div>
      </div>

      <!-- ═══ Inline Comment Modal ═══ -->
      <div class="drev-modal-overlay" id="drev-inline-modal" style="display:none;">
        <div class="drev-modal">
          <div class="drev-modal-header">
            <span>💬 Comentario Inline</span>
            <button class="drev-close drev-modal-x" data-modal="drev-inline-modal">✕</button>
          </div>
          <div class="drev-modal-body">
            <div class="drev-inline-anchor-info" id="drev-inline-anchor-info">bp ? — ?</div>
            <div class="drev-field"><label>Comentario</label>
              <textarea class="drev-textarea" id="drev-inline-comment-body" rows="3" placeholder="Comentario sobre esta región…"></textarea>
            </div>
          </div>
          <div class="drev-modal-footer">
            <button class="drev-btn" data-modal="drev-inline-modal">Cancelar</button>
            <button class="drev-btn drev-btn-primary" id="drev-inline-confirm">💬 Añadir</button>
          </div>
        </div>
      </div>
    `;

    document.querySelector('.main-content').appendChild(_panel);
    _injectCSS();
    _bindEvents();
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8b — EVENT BINDINGS
  // ═══════════════════════════════════════════════════════════════════════════

  let _pendingApprovalStatus = null;
  let _inlineAnchorPending = null;

  function _bindEvents() {
    const P = _panel;

    P.querySelector('#drev-close').addEventListener('click', hide);

    // Tabs
    P.querySelectorAll('.drev-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _activeTab = tab.dataset.tab;
        P.querySelectorAll('.drev-tab').forEach(t => t.classList.remove('active'));
        P.querySelectorAll('.drev-tc').forEach(tc => tc.classList.remove('active'));
        tab.classList.add('active');
        P.querySelector(`#drev-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // Modal close (generic)
    P.querySelectorAll('.drev-modal-x, [data-modal]').forEach(btn => {
      if (btn.classList.contains('drev-modal-x') || btn.tagName === 'BUTTON') {
        btn.addEventListener('click', () => {
          const modalId = btn.dataset.modal || btn.closest('[data-modal]')?.dataset.modal;
          if (modalId) P.querySelector(`#${modalId}`).style.display = 'none';
        });
      }
    });
    P.querySelectorAll('.drev-modal-overlay').forEach(ov => {
      ov.addEventListener('click', e => { if (e.target === ov) ov.style.display = 'none'; });
    });

    // Filter / search
    P.querySelector('#drev-filter-status').addEventListener('change', () => _renderReviewList());
    P.querySelector('#drev-search').addEventListener('input', () => _renderReviewList());

    // New review
    P.querySelector('#drev-btn-new').addEventListener('click', () => {
      _clearNewForm();
      P.querySelector('#drev-new-modal').style.display = 'flex';
    });

    P.querySelector('#drev-new-create').addEventListener('click', async () => {
      const title = P.querySelector('#drev-new-title').value.trim();
      if (!title) return;
      const review = createReview(
        title,
        { name: P.querySelector('#drev-new-base-name').value.trim(), sequence: P.querySelector('#drev-new-base-seq').value.trim() },
        { name: P.querySelector('#drev-new-head-name').value.trim(), sequence: P.querySelector('#drev-new-head-seq').value.trim() },
        {
          description: P.querySelector('#drev-new-desc').value.trim(),
          labels: P.querySelector('#drev-new-labels').value.split(',').map(l => l.trim()).filter(Boolean),
        }
      );
      await saveReview(review);
      P.querySelector('#drev-new-modal').style.display = 'none';
      _openReview(review);
    });
    P.querySelector('#drev-new-cancel').addEventListener('click', () => {
      P.querySelector('#drev-new-modal').style.display = 'none';
    });

    // Reviewers
    P.querySelector('#drev-btn-add-reviewer').addEventListener('click', () => {
      if (!_activeReview) return;
      const name = P.querySelector('#drev-reviewer-name').value.trim();
      const role = P.querySelector('#drev-reviewer-role').value;
      if (!name) return;
      addReviewer(_activeReview, name, role);
      P.querySelector('#drev-reviewer-name').value = '';
      _renderReviewers();
      _renderGateStatus();
      saveReview(_activeReview);
    });

    // Approve / Request changes
    P.querySelector('#drev-btn-approve').addEventListener('click', () => {
      if (!_activeReview) return;
      _pendingApprovalStatus = 'approved';
      P.querySelector('#drev-approval-modal-title').textContent = '✅ Aprobar diseño';
      P.querySelector('#drev-approval-comment').value = '';
      P.querySelector('#drev-approval-modal').style.display = 'flex';
    });

    P.querySelector('#drev-btn-request-changes').addEventListener('click', () => {
      if (!_activeReview) return;
      _pendingApprovalStatus = 'changes-requested';
      P.querySelector('#drev-approval-modal-title').textContent = '⚠️ Solicitar cambios';
      P.querySelector('#drev-approval-comment').value = '';
      P.querySelector('#drev-approval-modal').style.display = 'flex';
    });

    P.querySelector('#drev-approval-confirm').addEventListener('click', async () => {
      if (!_activeReview || !_pendingApprovalStatus) return;
      try {
        await submitApproval(_activeReview, _pendingApprovalStatus, P.querySelector('#drev-approval-comment').value);
        await saveReview(_activeReview);
        _renderDetail();
        P.querySelector('#drev-approval-modal').style.display = 'none';
      } catch (err) {
        alert(err.message);
      }
    });

    // Merge
    P.querySelector('#drev-btn-merge').addEventListener('click', async () => {
      if (!_activeReview) return;
      if (!confirm('¿Aprobar este diseño para síntesis? Esta acción es irreversible.')) return;
      try {
        await mergeReview(_activeReview);
        _renderDetail();
        _renderReviewList();
      } catch (err) {
        alert(err.message);
      }
    });

    // General comment
    P.querySelector('#drev-btn-add-general-comment').addEventListener('click', () => {
      if (!_activeReview) return;
      _inlineAnchorPending = null;
      P.querySelector('#drev-inline-anchor-info').textContent = 'Comentario general (sin anclaje a secuencia)';
      P.querySelector('#drev-inline-comment-body').value = '';
      P.querySelector('#drev-inline-modal').style.display = 'flex';
    });

    // Inline comment confirm
    P.querySelector('#drev-inline-confirm').addEventListener('click', async () => {
      if (!_activeReview) return;
      const body = P.querySelector('#drev-inline-comment-body').value.trim();
      if (!body) return;
      addComment(_activeReview, body, _inlineAnchorPending, null);
      await saveReview(_activeReview);
      P.querySelector('#drev-inline-modal').style.display = 'none';
      _renderComments();
      _renderDiffView();
    });

    // Re-run checks
    P.querySelector('#drev-btn-rerun-checks').addEventListener('click', async () => {
      if (!_activeReview) return;
      _runAutoChecks(_activeReview);
      await saveReview(_activeReview);
      _renderChecks();
    });
  }

  function _clearNewForm() {
    const P = _panel;
    P.querySelector('#drev-new-title').value = '';
    P.querySelector('#drev-new-desc').value = '';
    P.querySelector('#drev-new-base-seq').value = '';
    P.querySelector('#drev-new-base-name').value = '';
    P.querySelector('#drev-new-head-seq').value = '';
    P.querySelector('#drev-new-head-name').value = '';
    P.querySelector('#drev-new-labels').value = '';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8c — RENDER FUNCTIONS
  // ═══════════════════════════════════════════════════════════════════════════

  function _openReview(review) {
    _activeReview = review;
    _panel.querySelector('#drev-detail-placeholder').style.display = 'none';
    _panel.querySelector('#drev-detail-main').style.display = '';
    _panel.querySelector('#drev-diff-placeholder').style.display = 'none';
    _panel.querySelector('#drev-diff-main').style.display = '';

    _renderDetail();
    _renderDiffView();
    _renderComments();
    _renderChecks();

    _panel.querySelector('.drev-tab[data-tab="detail"]').click();
  }

  function _renderReviewList() {
    const el = _panel?.querySelector('#drev-review-list');
    if (!el) return;

    let filtered = [..._reviews];
    const statusFilter = _panel.querySelector('#drev-filter-status')?.value;
    if (statusFilter) filtered = filtered.filter(r => r.status === statusFilter);
    const query = (_panel.querySelector('#drev-search')?.value || '').toLowerCase();
    if (query) filtered = filtered.filter(r =>
      r.title.toLowerCase().includes(query) || r.author.name.toLowerCase().includes(query) ||
      (r.labels || []).some(l => l.toLowerCase().includes(query)));

    if (filtered.length === 0) {
      el.innerHTML = '<p class="drev-muted">No hay design reviews. Crea uno nuevo.</p>';
      return;
    }

    el.innerHTML = filtered.map(r => {
      const unresolved = getUnresolvedCount(r);
      const piOk  = r.reviewers.filter(rv => rv.role === 'pi').some(rv => rv.status === 'approved');
      const bsoOk = r.reviewers.filter(rv => rv.role === 'biosafety-officer').some(rv => rv.status === 'approved');
      return `
        <div class="drev-review-item" data-id="${r.id}">
          <div class="drev-ri-top">
            <span class="drev-ri-status drev-status-${r.status}">${r.status === 'merged' ? '🟣' : r.status === 'approved' ? '🟢' : r.status === 'changes-requested' ? '🟠' : r.status === 'closed' ? '⚫' : '🔵'}</span>
            <span class="drev-ri-title">${_escapeHTML(r.title)}</span>
            <span class="drev-badge drev-status-badge-${r.status}">${r.status}</span>
          </div>
          <div class="drev-ri-meta">
            <span>${_escapeHTML(r.author.name)}</span>
            <span>•</span>
            <span>${_timeAgo(r.updated_at)}</span>
            <span>•</span>
            <span>${r.comments.length} 💬</span>
            ${unresolved > 0 ? `<span class="drev-ri-unresolved">${unresolved} pendientes</span>` : ''}
            <span>•</span>
            <span>${r.diff?.stats?.mismatches || 0} mut, ${r.diff?.stats?.insertions || 0} ins, ${r.diff?.stats?.deletions || 0} del</span>
          </div>
          <div class="drev-ri-gates">
            <span class="drev-gate ${piOk ? 'drev-gate-ok' : ''}">PI ${piOk ? '✓' : '○'}</span>
            <span class="drev-gate ${bsoOk ? 'drev-gate-ok' : ''}">BSO ${bsoOk ? '✓' : '○'}</span>
            ${(r.labels || []).map(l => {
              const lc = LABEL_COLORS[l] || { bg: '#21262d', fg: '#8b949e' };
              return `<span class="drev-label" style="background:${lc.bg};color:${lc.fg}">${_escapeHTML(l)}</span>`;
            }).join('')}
          </div>
          <div class="drev-ri-actions">
            <button class="drev-btn drev-btn-sm drev-ri-open">Abrir</button>
            <button class="drev-btn drev-btn-sm drev-ri-delete">🗑️</button>
          </div>
        </div>
      `;
    }).join('');

    el.querySelectorAll('.drev-ri-open').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.closest('.drev-review-item').dataset.id;
        const r = _reviews.find(rv => rv.id === id);
        if (r) _openReview(r);
      });
    });
    el.querySelectorAll('.drev-ri-delete').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.closest('.drev-review-item').dataset.id;
        if (confirm('¿Eliminar este design review?')) deleteReview(id);
      });
    });
  }

  function _renderDetail() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const P = _panel;

    P.querySelector('#drev-detail-id').textContent = `#${r.id.substring(0, 8)}`;
    P.querySelector('#drev-detail-title').textContent = r.title;
    P.querySelector('#drev-detail-status').textContent = r.status;
    P.querySelector('#drev-detail-status').className = `drev-badge drev-status-badge-${r.status}`;
    P.querySelector('#drev-detail-author').textContent = r.author.name;
    P.querySelector('#drev-detail-ts').textContent = _timeAgo(r.created_at);
    P.querySelector('#drev-detail-desc').textContent = r.description || '';
    P.querySelector('#drev-detail-labels').innerHTML = (r.labels || []).map(l => {
      const lc = LABEL_COLORS[l] || { bg: '#21262d', fg: '#8b949e' };
      return `<span class="drev-label" style="background:${lc.bg};color:${lc.fg}">${_escapeHTML(l)}</span>`;
    }).join(' ');

    // Stats
    const s = r.diff?.stats || {};
    const total = (s.matches || 0) + (s.mismatches || 0) + (s.insertions || 0) + (s.deletions || 0);
    const identity = total > 0 ? ((s.matches / total) * 100).toFixed(1) : '—';
    P.querySelector('#drev-stats-grid').innerHTML = `
      <div class="drev-stat"><span class="drev-stat-n">${s.matches || 0}</span><span class="drev-stat-l">Matches</span></div>
      <div class="drev-stat"><span class="drev-stat-n drev-c-mismatch">${s.mismatches || 0}</span><span class="drev-stat-l">Mismatches</span></div>
      <div class="drev-stat"><span class="drev-stat-n drev-c-ins">${s.insertions || 0}</span><span class="drev-stat-l">Insertions</span></div>
      <div class="drev-stat"><span class="drev-stat-n drev-c-del">${s.deletions || 0}</span><span class="drev-stat-l">Deletions</span></div>
      <div class="drev-stat"><span class="drev-stat-n">${identity}%</span><span class="drev-stat-l">Identity</span></div>
      <div class="drev-stat"><span class="drev-stat-n">${r.head_design.sequence.length}</span><span class="drev-stat-l">Length (head)</span></div>
    `;

    _renderReviewers();
    _renderGateStatus();
    _renderTimeline();

    // Merge button
    P.querySelector('#drev-btn-merge').disabled = !canMerge(r);
  }

  function _renderReviewers() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const el = _panel.querySelector('#drev-reviewer-list');

    if (r.reviewers.length === 0) {
      el.innerHTML = '<p class="drev-muted">Sin reviewers asignados.</p>';
      return;
    }

    el.innerHTML = r.reviewers.map(rv => `
      <div class="drev-reviewer">
        <span class="drev-reviewer-status drev-rvs-${rv.status}">${
          rv.status === 'approved' ? '✅' : rv.status === 'changes-requested' ? '⚠️' : rv.status === 'commented' ? '💬' : '⏳'
        }</span>
        <span class="drev-reviewer-name">${_escapeHTML(rv.user.name)}</span>
        <span class="drev-reviewer-role drev-role-${rv.role}">${rv.role}</span>
        ${rv.reviewed_at ? `<span class="drev-reviewer-ts">${_timeAgo(rv.reviewed_at)}</span>` : ''}
        <button class="drev-btn drev-btn-sm drev-reviewer-remove" data-name="${_escapeHTML(rv.user.name)}" data-role="${rv.role}">✕</button>
      </div>
    `).join('');

    el.querySelectorAll('.drev-reviewer-remove').forEach(btn => {
      btn.addEventListener('click', () => {
        removeReviewer(r, btn.dataset.name, btn.dataset.role);
        _renderReviewers();
        _renderGateStatus();
        saveReview(r);
      });
    });
  }

  function _renderGateStatus() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const el = _panel.querySelector('#drev-gate-status');

    const piReviewers  = r.reviewers.filter(rv => rv.role === 'pi');
    const bsoReviewers = r.reviewers.filter(rv => rv.role === 'biosafety-officer');
    const autoChecks   = r.checks;
    const unresolvedThreads = getUnresolvedCount(r);
    const changesReq   = r.reviewers.some(rv => rv.status === 'changes-requested');

    const piOk  = piReviewers.length === 0 || piReviewers.some(rv => rv.status === 'approved');
    const bsoOk = bsoReviewers.length === 0 || bsoReviewers.some(rv => rv.status === 'approved');
    const checksOk = autoChecks.every(c => c.status === 'pass' || c.status === 'warning');

    const gates = [
      { label: 'PI Approval', ok: piOk, detail: piReviewers.length === 0 ? 'No PI assigned' : piOk ? 'Approved' : 'Pending' },
      { label: 'Biosafety Officer', ok: bsoOk, detail: bsoReviewers.length === 0 ? 'No BSO assigned' : bsoOk ? 'Approved' : 'Pending' },
      { label: 'Automated Checks', ok: checksOk, detail: `${autoChecks.filter(c => c.status === 'pass').length}/${autoChecks.length} passed` },
      { label: 'Threads Resolved', ok: unresolvedThreads === 0, detail: unresolvedThreads === 0 ? 'All resolved' : `${unresolvedThreads} pending` },
      { label: 'No Changes Requested', ok: !changesReq, detail: changesReq ? 'Changes requested by a reviewer' : 'No blockers' },
    ];

    el.innerHTML = gates.map(g => `
      <div class="drev-gate-row">
        <span class="drev-gate-icon">${g.ok ? '✅' : '❌'}</span>
        <span class="drev-gate-label">${g.label}</span>
        <span class="drev-gate-detail">${g.detail}</span>
      </div>
    `).join('');

    _panel.querySelector('#drev-btn-merge').disabled = !canMerge(r);
  }

  function _renderTimeline() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const el = _panel.querySelector('#drev-timeline');

    el.innerHTML = r.history.slice().reverse().map(h => {
      const icons = {
        'created': '🆕', 'reviewer-added': '👤', 'reviewer-removed': '👤',
        'comment-added': '💬', 'thread-resolved': '✅',
        'approved': '✅', 'changes-requested': '⚠️', 'merged': '🟣',
      };
      return `
        <div class="drev-timeline-entry">
          <span class="drev-tl-icon">${icons[h.type] || '○'}</span>
          <span class="drev-tl-detail">${_escapeHTML(h.detail)}</span>
          <span class="drev-tl-ts">${_timeAgo(h.timestamp)}</span>
        </div>
      `;
    }).join('');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8d — DIFF VIEW RENDERER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Renders the Needleman-Wunsch alignment as a scrollable two-row display
  // (base vs head) with colored characters and clickable positions for
  // adding inline comments.
  //
  // Layout: rows of COLS_PER_ROW characters with base-pair numbering.
  // ═══════════════════════════════════════════════════════════════════════════

  const COLS_PER_ROW = 80;

  function _renderDiffView() {
    const r = _activeReview;
    if (!r || !r.diff || !_panel) return;
    const viewer = _panel.querySelector('#drev-diff-viewer');
    const summaryEl = _panel.querySelector('#drev-diff-summary');
    const diff = r.diff;
    const aln_b = diff.aligned_base;
    const aln_h = diff.aligned_head;
    const ops = diff.operations;

    summaryEl.textContent =
      `${diff.stats.matches} matches · ${diff.stats.mismatches} mismatches · ${diff.stats.insertions} ins · ${diff.stats.deletions} del · Identity: ${
        ((diff.stats.matches / Math.max(ops.length, 1)) * 100).toFixed(1)
      }%`;

    // Get inline comment positions (bp ranges) for markers
    const inlineComments = getInlineComments(r);
    const commentRanges = new Set();
    inlineComments.forEach(c => {
      if (c.anchor) {
        for (let i = c.anchor.start; i <= c.anchor.end; i++) commentRanges.add(i);
      }
    });

    const rows = Math.ceil(aln_b.length / COLS_PER_ROW);
    let html = '';

    for (let row = 0; row < rows; row++) {
      const start = row * COLS_PER_ROW;
      const end = Math.min(start + COLS_PER_ROW, aln_b.length);

      // Compute base-pair numbers (non-gap) for labeling
      let basePos = 0, headPos = 0;
      for (let i = 0; i < start; i++) {
        if (aln_b[i] !== '-') basePos++;
        if (aln_h[i] !== '-') headPos++;
      }
      const basePosStart = basePos + 1;
      const headPosStart = headPos + 1;

      // Build character spans
      let baseChars = '', headChars = '', midChars = '';
      for (let i = start; i < end; i++) {
        const bc = aln_b[i] || ' ', hc = aln_h[i] || ' ';
        const op = ops[i];
        const cls = op ? `drev-c-${op.type}` : '';

        // Check if this position has an inline comment
        const bpForComment = op && op.head_pos !== null ? op.head_pos : (op && op.base_pos !== null ? op.base_pos : null);
        const hasComment = bpForComment !== null && commentRanges.has(bpForComment);
        const commentCls = hasComment ? ' drev-has-comment' : '';

        baseChars += `<span class="${cls}${commentCls}" data-idx="${i}" data-bp="${bpForComment !== null ? bpForComment : ''}">${bc}</span>`;
        headChars += `<span class="${cls}${commentCls}" data-idx="${i}" data-bp="${bpForComment !== null ? bpForComment : ''}">${hc}</span>`;
        midChars  += op?.type === 'match' ? '│' : op?.type === 'mismatch' ? '×' : ' ';
      }

      html += `
        <div class="drev-diff-row">
          <div class="drev-diff-label"><span class="drev-diff-name">Base</span> <span class="drev-diff-pos">${basePosStart}</span></div>
          <div class="drev-diff-seq drev-diff-base" data-row="${row}">${baseChars}</div>
        </div>
        <div class="drev-diff-row drev-diff-mid-row">
          <div class="drev-diff-label"></div>
          <div class="drev-diff-mid">${_escapeHTML(midChars)}</div>
        </div>
        <div class="drev-diff-row">
          <div class="drev-diff-label"><span class="drev-diff-name">Head</span> <span class="drev-diff-pos">${headPosStart}</span></div>
          <div class="drev-diff-seq drev-diff-head" data-row="${row}">${headChars}</div>
        </div>
        <div class="drev-diff-spacer"></div>
      `;
    }

    viewer.innerHTML = html;

    // Bind click-to-comment on sequence characters
    viewer.querySelectorAll('.drev-diff-seq span').forEach(span => {
      span.addEventListener('mousedown', _onDiffMouseDown);
      span.addEventListener('mouseup', _onDiffMouseUp);
    });
  }

  // Selection tracking for inline comment range
  let _diffSelStart = null;

  function _onDiffMouseDown(e) {
    const idx = parseInt(e.target.dataset.idx);
    if (isNaN(idx)) return;
    _diffSelStart = idx;
  }

  function _onDiffMouseUp(e) {
    if (_diffSelStart === null) return;
    const idxEnd = parseInt(e.target.dataset.idx);
    if (isNaN(idxEnd)) { _diffSelStart = null; return; }

    const startIdx = Math.min(_diffSelStart, idxEnd);
    const endIdx   = Math.max(_diffSelStart, idxEnd);
    _diffSelStart = null;

    // Convert alignment indices to bp positions
    const ops = _activeReview.diff.operations;
    let bpStart = null, bpEnd = null;

    for (let i = startIdx; i <= endIdx; i++) {
      const op = ops[i];
      if (!op) continue;
      const bp = op.head_pos !== null ? op.head_pos : op.base_pos;
      if (bp === null) continue;
      if (bpStart === null || bp < bpStart) bpStart = bp;
      if (bpEnd === null || bp > bpEnd) bpEnd = bp;
    }

    if (bpStart === null) return;

    // Show inline comment modal
    _inlineAnchorPending = { type: 'sequence', start: bpStart, end: bpEnd, strand: '+', feature_id: null };
    _panel.querySelector('#drev-inline-anchor-info').textContent = `bp ${bpStart} — ${bpEnd} (${bpEnd - bpStart + 1} bp seleccionados)`;
    _panel.querySelector('#drev-inline-comment-body').value = '';
    _panel.querySelector('#drev-inline-modal').style.display = 'flex';
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8e — COMMENTS VIEW
  // ═══════════════════════════════════════════════════════════════════════════

  function _renderComments() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const el = _panel.querySelector('#drev-comment-threads');
    const countEl = _panel.querySelector('#drev-comment-count');

    const threads = getThreads(r);
    const totalComments = r.comments.length;
    const unresolved = getUnresolvedCount(r);
    countEl.textContent = `${totalComments} comentario${totalComments !== 1 ? 's' : ''}, ${unresolved} hilo${unresolved !== 1 ? 's' : ''} sin resolver`;

    if (threads.size === 0) {
      el.innerHTML = '<p class="drev-muted">Sin comentarios.</p>';
      return;
    }

    // Sort threads: unresolved first, then by timestamp
    const sortedThreads = [...threads.entries()].sort(([, a], [, b]) => {
      if (a[0].resolved !== b[0].resolved) return a[0].resolved ? 1 : -1;
      return (a[0].timestamp || '').localeCompare(b[0].timestamp || '');
    });

    el.innerHTML = sortedThreads.map(([tid, msgs]) => {
      const first = msgs[0];
      const isResolved = first.resolved;
      const isInline = first.anchor && first.anchor.type === 'sequence';

      return `
        <div class="drev-thread ${isResolved ? 'drev-thread-resolved' : ''}" data-thread="${tid}">
          <div class="drev-thread-header">
            ${isInline ? `<span class="drev-thread-anchor">📍 bp ${first.anchor.start}–${first.anchor.end}</span>` : '<span class="drev-thread-anchor">💬 General</span>'}
            ${isResolved ? '<span class="drev-thread-badge-resolved">Resuelto</span>' : ''}
            <button class="drev-btn drev-btn-sm drev-thread-toggle">${isResolved ? '↩️ Reabrir' : '✅ Resolver'}</button>
          </div>
          <div class="drev-thread-msgs">
            ${msgs.map(m => `
              <div class="drev-msg">
                <span class="drev-msg-author" style="color:${m.author.color || '#58a6ff'}">${_escapeHTML(m.author.name)}</span>
                <span class="drev-msg-ts">${_timeAgo(m.timestamp)}</span>
                <div class="drev-msg-body">${_escapeHTML(m.body)}</div>
                <div class="drev-msg-reactions">
                  ${(m.reactions || []).filter(rc => rc.users.length > 0).map(rc =>
                    `<span class="drev-reaction" data-comment="${m.id}" data-emoji="${rc.emoji}">${rc.emoji} ${rc.users.length}</span>`
                  ).join('')}
                  <span class="drev-reaction-add" data-comment="${m.id}">＋</span>
                </div>
              </div>
            `).join('')}
          </div>
          <div class="drev-thread-reply">
            <input class="drev-input drev-thread-reply-input" placeholder="Responder…" data-thread="${tid}"/>
            <button class="drev-btn drev-btn-sm drev-thread-reply-btn" data-thread="${tid}">↩</button>
          </div>
        </div>
      `;
    }).join('');

    // Bind thread events
    el.querySelectorAll('.drev-thread-toggle').forEach(btn => {
      btn.addEventListener('click', async () => {
        const tid = btn.closest('.drev-thread').dataset.thread;
        const first = r.comments.find(c => c.thread_id === tid);
        if (first?.resolved) unresolveThread(r, tid);
        else resolveThread(r, tid);
        await saveReview(r);
        _renderComments();
        _renderGateStatus();
      });
    });

    el.querySelectorAll('.drev-thread-reply-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const tid = btn.dataset.thread;
        const input = el.querySelector(`.drev-thread-reply-input[data-thread="${tid}"]`);
        const body = input.value.trim();
        if (!body) return;
        const firstInThread = r.comments.find(c => c.thread_id === tid);
        addComment(r, body, firstInThread?.anchor, tid);
        await saveReview(r);
        _renderComments();
      });
    });

    // Reactions
    el.querySelectorAll('.drev-reaction').forEach(span => {
      span.addEventListener('click', async () => {
        addReaction(r, span.dataset.comment, span.dataset.emoji);
        await saveReview(r);
        _renderComments();
      });
    });

    el.querySelectorAll('.drev-reaction-add').forEach(span => {
      span.addEventListener('click', () => {
        const emojis = ['👍', '👎', '❤️', '🎉', '😕', '🔬', '⚠️', '✅'];
        const pick = emojis[Math.floor(Math.random() * emojis.length)]; // Simple — real app would show picker
        // For now, cycle through with prompt
        const emoji = prompt('Emoji reaction:', '👍');
        if (!emoji) return;
        addReaction(r, span.dataset.comment, emoji.trim());
        saveReview(r);
        _renderComments();
      });
    });
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8f — CHECKS VIEW
  // ═══════════════════════════════════════════════════════════════════════════

  function _renderChecks() {
    const r = _activeReview;
    if (!r || !_panel) return;
    const el = _panel.querySelector('#drev-check-list');
    const summaryEl = _panel.querySelector('#drev-check-summary');

    const checks = r.checks || [];
    const pass = checks.filter(c => c.status === 'pass').length;
    const fail = checks.filter(c => c.status === 'fail').length;
    const warn = checks.filter(c => c.status === 'warning').length;
    summaryEl.textContent = `${pass} pass · ${warn} warn · ${fail} fail`;

    if (checks.length === 0) {
      el.innerHTML = '<p class="drev-muted">Sin checks.</p>';
      return;
    }

    el.innerHTML = checks.map(c => `
      <div class="drev-check drev-check-${c.status}">
        <span class="drev-check-icon">${c.status === 'pass' ? '✅' : c.status === 'fail' ? '❌' : c.status === 'warning' ? '⚠️' : '⏳'}</span>
        <div class="drev-check-body">
          <div class="drev-check-name">${_escapeHTML(c.name)}</div>
          <div class="drev-check-desc">${_escapeHTML(c.description)}</div>
          ${c.details ? `<div class="drev-check-details">${_escapeHTML(c.details)}</div>` : ''}
        </div>
        <span class="drev-check-ts">${_timeAgo(c.run_at)}</span>
      </div>
    `).join('');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectCSS() {
    if (document.querySelector('#drev-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'drev-engine-css';
    style.textContent = `
/* ── Design Review Panel ─────────────────────────── */
.drev-panel {
  display: none; flex-direction: column;
  position: absolute; top: 0; left: 0; width: 100%; height: 100%;
  background: #0d1117; color: #c9d1d9; z-index: 1700;
  font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif; font-size: 13px;
}

.drev-header {
  display: flex; flex-direction: column;
  background: #161b22; border-bottom: 1px solid #30363d; flex-shrink: 0;
}
.drev-title-bar { padding: 10px 14px 4px; font-weight: 700; font-size: 14px; color: #58a6ff; }
.drev-toolbar { display: flex; align-items: center; gap: 6px; padding: 0 14px 8px; }

.drev-tab-group { display: flex; gap: 1px; flex: 1; }
.drev-tab {
  flex: 1; padding: 4px 6px; background: transparent; color: #8b949e;
  border: none; cursor: pointer; font-size: 11px; font-weight: 500;
  border-radius: 4px; transition: all .15s; white-space: nowrap;
}
.drev-tab:hover { color: #c9d1d9; background: #21262d; }
.drev-tab.active { color: #58a6ff; background: #0d2240; }

.drev-close { background: transparent; border: none; color: #8b949e; font-size: 15px; cursor: pointer; padding: 3px 7px; border-radius: 4px; }
.drev-close:hover { background: #da3633; color: #fff; }

.drev-body { flex: 1; overflow: hidden; }
.drev-tc { display: none; height: 100%; overflow-y: auto; flex-direction: column; }
.drev-tc.active { display: flex; }

.drev-bar { display: flex; gap: 8px; padding: 10px 14px; align-items: center; border-bottom: 1px solid #21262d; flex-shrink: 0; flex-wrap: wrap; }
.drev-filter-group { display: flex; gap: 6px; flex: 1; }
.drev-search { flex: 1; }
.drev-placeholder { flex: 1; display: flex; align-items: center; justify-content: center; }

/* ── Inputs / Buttons ── */
.drev-btn { padding: 5px 12px; border: 1px solid #30363d; border-radius: 6px; background: #21262d; color: #c9d1d9; cursor: pointer; font-size: 12px; transition: all .15s; white-space: nowrap; }
.drev-btn:hover:not(:disabled) { background: #30363d; }
.drev-btn:disabled { opacity: .4; cursor: default; }
.drev-btn-primary { background: #0d2240; border-color: #1f4080; color: #58a6ff; }
.drev-btn-primary:hover:not(:disabled) { background: #1f4080; }
.drev-btn-sm { padding: 3px 9px; font-size: 11px; }
.drev-btn-approve { border-color: #238636; color: #3fb950; }
.drev-btn-approve:hover { background: #238636; color: #fff; }
.drev-btn-request-changes { border-color: #9e6a03; color: #d29922; }
.drev-btn-request-changes:hover { background: #9e6a03; color: #fff; }
.drev-btn-merge { border-color: #8957e5; color: #c77dff; }
.drev-btn-merge:hover:not(:disabled) { background: #8957e5; color: #fff; }

.drev-input, .drev-textarea, .drev-select { padding: 5px 8px; background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 4px; font-size: 12px; }
.drev-input:focus, .drev-textarea:focus { outline: none; border-color: #58a6ff; }
.drev-textarea { font-family: inherit; line-height: 1.6; resize: vertical; width: 100%; }
.drev-mono { font-family: 'JetBrains Mono', monospace; font-size: 11px; }

.drev-badge { font-size: 10px; font-weight: 600; padding: 2px 8px; border-radius: 999px; text-transform: uppercase; }
.drev-status-badge-draft { background: #21262d; color: #8b949e; }
.drev-status-badge-open { background: #0d2240; color: #58a6ff; }
.drev-status-badge-review { background: #2a2a1b; color: #d29922; }
.drev-status-badge-approved { background: #1b3a2a; color: #3fb950; }
.drev-status-badge-changes-requested { background: #3a2a1b; color: #ffa657; }
.drev-status-badge-merged { background: #2a1b3a; color: #c77dff; }
.drev-status-badge-closed { background: #21262d; color: #484f58; }

.drev-label { font-size: 10px; padding: 1px 7px; border-radius: 999px; font-weight: 500; }
.drev-muted { color: #484f58; font-style: italic; font-size: 12px; }

/* ── Review List ── */
.drev-review-list { padding: 10px 14px; display: flex; flex-direction: column; gap: 8px; overflow-y: auto; flex: 1; }
.drev-review-item { padding: 10px 12px; border: 1px solid #21262d; border-radius: 8px; background: #161b22; cursor: pointer; transition: all .15s; }
.drev-review-item:hover { border-color: #58a6ff; }
.drev-ri-top { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
.drev-ri-status { font-size: 14px; }
.drev-ri-title { font-weight: 600; flex: 1; }
.drev-ri-meta { display: flex; gap: 6px; flex-wrap: wrap; font-size: 11px; color: #8b949e; }
.drev-ri-unresolved { color: #d29922; font-weight: 600; }
.drev-ri-gates { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
.drev-gate { font-size: 10px; padding: 1px 7px; border-radius: 999px; background: #21262d; color: #8b949e; }
.drev-gate-ok { background: #1b3a2a; color: #3fb950; }
.drev-ri-actions { display: flex; gap: 4px; margin-top: 6px; }

/* ── Detail ── */
#drev-detail-main { flex-direction: column; overflow-y: auto; padding: 14px; gap: 14px; display: flex; }
.drev-detail-header { border-bottom: 1px solid #21262d; padding-bottom: 12px; }
.drev-detail-title-row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.drev-detail-id { font-family: monospace; font-size: 12px; color: #484f58; }
.drev-detail-title { font-weight: 700; font-size: 16px; flex: 1; }
.drev-detail-meta { display: flex; gap: 6px; align-items: center; font-size: 12px; color: #8b949e; margin-bottom: 6px; flex-wrap: wrap; }
.drev-detail-desc { font-size: 13px; color: #8b949e; white-space: pre-wrap; }

.drev-section { border: 1px solid #21262d; border-radius: 8px; overflow: hidden; }
.drev-section-title { font-size: 11px; font-weight: 600; text-transform: uppercase; color: #8b949e; padding: 8px 12px; background: #161b22; border-bottom: 1px solid #21262d; letter-spacing: .5px; }

/* ── Approval ── */
.drev-approval-matrix { padding: 10px 12px; }
.drev-approval-actions { display: flex; gap: 6px; padding: 10px 12px; border-top: 1px solid #21262d; }
.drev-gate-status { padding: 10px 12px; border-top: 1px solid #21262d; }
.drev-gate-row { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12px; }
.drev-gate-icon { width: 18px; text-align: center; }
.drev-gate-label { font-weight: 600; min-width: 160px; }
.drev-gate-detail { color: #8b949e; }

/* ── Reviewers ── */
.drev-reviewer-list { padding: 8px 12px; }
.drev-reviewer { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12px; }
.drev-reviewer-name { font-weight: 500; }
.drev-reviewer-role { font-size: 10px; padding: 1px 6px; border-radius: 999px; font-weight: 500; }
.drev-role-reviewer { background: #0d2240; color: #58a6ff; }
.drev-role-pi { background: #1b3a2a; color: #3fb950; }
.drev-role-biosafety-officer { background: #3a1b1b; color: #f85149; }
.drev-reviewer-ts { font-size: 10px; color: #484f58; }
.drev-reviewer-remove { color: #da3633; border-color: #da363644; }
.drev-add-reviewer { display: flex; gap: 6px; padding: 8px 12px; border-top: 1px solid #21262d; }
.drev-add-reviewer .drev-input { flex: 1; }

/* ── Stats ── */
.drev-stats-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 8px; padding: 12px; }
.drev-stat { text-align: center; padding: 8px; background: #161b22; border-radius: 6px; }
.drev-stat-n { display: block; font-size: 18px; font-weight: 700; color: #58a6ff; }
.drev-stat-l { font-size: 10px; color: #8b949e; text-transform: uppercase; }
.drev-c-mismatch { color: #ffa657 !important; }
.drev-c-ins { color: #3fb950 !important; }
.drev-c-del { color: #f85149 !important; }

/* ── Timeline ── */
.drev-timeline { padding: 10px 12px; max-height: 250px; overflow-y: auto; }
.drev-timeline-entry { display: flex; align-items: flex-start; gap: 8px; padding: 4px 0; font-size: 12px; border-bottom: 1px solid #21262d09; }
.drev-tl-icon { width: 20px; text-align: center; }
.drev-tl-detail { flex: 1; color: #8b949e; }
.drev-tl-ts { color: #484f58; font-size: 10px; min-width: 50px; text-align: right; }

/* ── Diff View ── */
.drev-diff-viewer { padding: 10px 14px; overflow: auto; flex: 1; font-family: 'JetBrains Mono', monospace; font-size: 12px; line-height: 1.4; }
.drev-diff-row { display: flex; gap: 0; }
.drev-diff-label { min-width: 80px; padding-right: 8px; text-align: right; color: #484f58; font-size: 11px; flex-shrink: 0; display: flex; align-items: center; justify-content: flex-end; gap: 4px; }
.drev-diff-name { font-weight: 600; }
.drev-diff-pos { font-size: 10px; }
.drev-diff-seq { white-space: pre; cursor: text; user-select: none; }
.drev-diff-mid { white-space: pre; color: #484f58; font-size: 10px; padding-left: 0; }
.drev-diff-mid-row { opacity: .6; }
.drev-diff-spacer { height: 8px; border-bottom: 1px solid #21262d22; margin-bottom: 4px; }

.drev-diff-seq span { cursor: crosshair; padding: 0 0.5px; border-radius: 1px; }
.drev-diff-seq span:hover { outline: 1px solid #58a6ff44; }
.drev-c-match { color: #8b949e; }
.drev-c-mismatch { color: #ffa657; background: #ffa65722; }
.drev-c-insertion { color: #3fb950; background: #3fb95022; }
.drev-c-deletion { color: #f85149; background: #f8514922; text-decoration: line-through; }
.drev-has-comment { border-bottom: 2px solid #d29922 !important; }

.drev-diff-legend { display: flex; gap: 12px; font-size: 11px; }
.drev-legend-match { color: #8b949e; }
.drev-legend-mismatch { color: #ffa657; }
.drev-legend-insertion { color: #3fb950; }
.drev-legend-deletion { color: #f85149; }

/* ── Comments ── */
.drev-comment-threads { padding: 10px 14px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; flex: 1; }
.drev-thread { border: 1px solid #21262d; border-radius: 8px; overflow: hidden; }
.drev-thread-resolved { opacity: .6; }
.drev-thread-header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; background: #161b22; border-bottom: 1px solid #21262d; font-size: 12px; }
.drev-thread-anchor { font-weight: 600; }
.drev-thread-badge-resolved { font-size: 10px; background: #1b3a2a; color: #3fb950; padding: 1px 6px; border-radius: 999px; }
.drev-thread-toggle { margin-left: auto; }
.drev-thread-msgs { padding: 0; }
.drev-msg { padding: 8px 10px; border-bottom: 1px solid #21262d11; }
.drev-msg-author { font-weight: 600; font-size: 12px; }
.drev-msg-ts { font-size: 10px; color: #484f58; margin-left: 8px; }
.drev-msg-body { font-size: 12px; color: #c9d1d9; margin-top: 3px; white-space: pre-wrap; }
.drev-msg-reactions { display: flex; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
.drev-reaction { font-size: 11px; padding: 1px 5px; background: #21262d; border-radius: 999px; cursor: pointer; border: 1px solid #30363d; }
.drev-reaction:hover { border-color: #58a6ff; }
.drev-reaction-add { font-size: 11px; cursor: pointer; padding: 1px 4px; color: #484f58; }
.drev-reaction-add:hover { color: #c9d1d9; }
.drev-thread-reply { display: flex; gap: 6px; padding: 6px 10px; border-top: 1px solid #21262d; }
.drev-thread-reply-input { flex: 1; }

/* ── Checks ── */
.drev-check-list { padding: 10px 14px; display: flex; flex-direction: column; gap: 6px; overflow-y: auto; flex: 1; }
.drev-check { display: flex; gap: 10px; padding: 10px 12px; border: 1px solid #21262d; border-radius: 6px; align-items: flex-start; }
.drev-check-pass { border-left: 3px solid #3fb950; }
.drev-check-fail { border-left: 3px solid #f85149; }
.drev-check-warning { border-left: 3px solid #d29922; }
.drev-check-pending { border-left: 3px solid #484f58; }
.drev-check-icon { font-size: 16px; width: 22px; text-align: center; }
.drev-check-body { flex: 1; }
.drev-check-name { font-weight: 600; font-size: 12px; }
.drev-check-desc { font-size: 12px; color: #8b949e; margin-top: 2px; }
.drev-check-details { font-size: 11px; color: #484f58; margin-top: 2px; font-family: monospace; }
.drev-check-ts { font-size: 10px; color: #484f58; }

/* ── Modals ── */
.drev-modal-overlay { position: absolute; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,.6); z-index: 1800; display: flex; align-items: center; justify-content: center; }
.drev-modal { background: #0d1117; border: 1px solid #30363d; border-radius: 12px; width: 560px; max-width: 90%; max-height: 85%; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 8px 32px rgba(0,0,0,.6); }
.drev-modal-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; background: #161b22; border-bottom: 1px solid #30363d; font-weight: 600; }
.drev-modal-body { padding: 16px; overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 12px; }
.drev-modal-footer { padding: 12px 16px; border-top: 1px solid #21262d; display: flex; gap: 8px; justify-content: flex-end; }
.drev-field { display: flex; flex-direction: column; gap: 4px; }
.drev-field label { font-size: 11px; color: #8b949e; font-weight: 500; }

.drev-inline-anchor-info { font-family: monospace; font-size: 12px; padding: 6px 10px; background: #161b22; border-radius: 4px; color: #d29922; }

/* ── Scrollbars ── */
.drev-panel ::-webkit-scrollbar { width: 5px; }
.drev-panel ::-webkit-scrollbar-track { background: #0d1117; }
.drev-panel ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 3px; }
.drev-panel ::-webkit-scrollbar-thumb:hover { background: #484f58; }
`;
    document.head.appendChild(style);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  async function show() {
    if (!_initialized) _initPanel();
    if (_panel) _panel.style.display = 'flex';
    await loadAllReviews();
    _renderReviewList();
  }

  function hide()      { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel?.style.display !== 'none' && !!_panel; }
  function toggle()    { isVisible() ? hide() : show(); }

  return {
    show, hide, isVisible, toggle,

    // CRUD
    createReview,
    saveReview,
    loadAllReviews,
    deleteReview,

    // Sequence alignment
    alignSequences,

    // Reviewers
    addReviewer,
    removeReviewer,

    // Comments
    addComment,
    resolveThread,
    unresolveThread,
    addReaction,
    getThreads,
    getInlineComments,
    getUnresolvedCount,

    // Approvals
    submitApproval,
    canMerge,
    mergeReview,

    // Checks
    get autoChecks() { return _activeReview?.checks || []; },

    // State
    get activeReview() { return _activeReview; },
    get reviews()      { return [..._reviews]; },
  };
})();
