/* ============================================================================
   SynBio Studio — Collaborative Editing Engine (collaborative-engine.js)

   Feature 13.1: Real-time multiplayer collaborative editing

   §1   RGA-CRDT (Replicated Growable Array) — character-level, convergent
   §2   Awareness Protocol — cursor positions, user presence
   §3   Vector Clock — causality tracking, total ordering of operations
   §4   Transport Layer — WebSocket (primary) + BroadcastChannel (local fallback)
   §5   Monaco Integration — applyRemoteOp, decorations, remote cursor overlays
   §6   Bio-Context Chat — message threading, codon-change annotations, diff
   §7   Session & User Management
   §8   Panel UI (4 tabs: Session | Cursors | Activity | Chat)
   §9   CSS
   §10  Public API

   CRDT Algorithm: RGA (Replicated Growable Array)
   ────────────────────────────────────────────────
   Roh et al. (2011) "Replicated abstract data types: Building blocks
   for collaborative applications". Journal of Parallel and Distributed
   Computing 71(3):354–368.

   Each character atom has a globally unique ID: UID = (siteId, seq)
   Operations:
     Insert(afterUID, char, uid)  — insert 'char' after atom with id 'afterUID'
     Delete(uid)                  — tombstone-mark atom with id 'uid'

   Alphabet head: sentinel atom UID(0,0) → beginning of document.

   Convergence properties:
     - Commutativity: Insert(a,c,u) ∘ Insert(b,d,v) = Insert(b,d,v) ∘ Insert(a,c,u)
     - Idempotency: applying same op twice ≡ applying once
     - Causality: vector clocks ensure ops arrive in causal order (buffered)

   Vector Clock:
     vc[siteId] = logical timestamp at that site
     Op causally ready iff ∀s: vc_op[s] ≤ vc_local[s] (except op's own site)

   Transport:
     Primary:  WebSocket to ws://localhost:3001 (collab-server.js)
     Fallback: BroadcastChannel("synbio-collab") — same-machine multi-window
     Offline:  single-user mode, ops buffered until reconnect

   Monaco Decorations:
     Remote cursors rendered as CSS ::after pseudo-elements via
     IContentWidget (Monaco API) — one widget per remote user.
     Selection highlights via model.deltaDecorations with custom CSS class.

   References:
   ────────────
   - RGA: Roh et al. (2011) JPDC 71:354–368
   - YATA (Yjs): Nicolaescu et al. (2016) ECSCW
   - Vector Clocks: Lamport (1978) CACM 21(7):558–565
   - Monaco IContentWidget: https://microsoft.github.io/monaco-editor/
   - BroadcastChannel: https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel
   ============================================================================ */

window.CollaborativeEngine = (() => {
  'use strict';

  // ═══════════════════════════════════════════════════════════════════════════
  // §1 — RGA-CRDT (Replicated Growable Array)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Document structure: doubly-linked list of atoms.
  // Each atom: { uid, char, deleted, next, prev }
  //   uid:     { siteId: string, seq: number }
  //   char:    single character (or '' for sentinel)
  //   deleted: boolean tombstone
  //   next/prev: doubly linked list pointers
  //
  // Atom UIDs compared lexicographically: (siteId, seq)
  //   Tie-break for concurrent inserts at same position: larger siteId wins.
  // ═══════════════════════════════════════════════════════════════════════════

  const UID_HEAD = { siteId: '\x00', seq: 0 };  // sentinel head atom

  /**
   * Serialize a UID to a string key for use in Maps.
   */
  function _uidKey(uid) { return `${uid.siteId}:${uid.seq}`; }

  /**
   * Compare two UIDs. Returns negative, 0, or positive.
   * Ordering: by siteId desc (larger site wins tie), then seq asc.
   */
  function _cmpUID(a, b) {
    if (a.siteId !== b.siteId) return a.siteId > b.siteId ? -1 : 1;
    return a.seq - b.seq;
  }

  /**
   * Create a new RGA document.
   * @returns {Object} RGA document
   */
  function createDoc() {
    const head = {
      uid: UID_HEAD,
      char: '',
      deleted: false,
      next: null,
      prev: null,
    };
    const atomMap = new Map();
    atomMap.set(_uidKey(UID_HEAD), head);

    return { head, atomMap, length: 0 };
  }

  /**
   * Apply an Insert operation to the RGA document.
   *
   * Inserts a new atom with uid 'newUID' and character 'char'
   * immediately after the atom identified by 'afterUID'.
   *
   * Handles concurrent inserts: if multiple atoms are inserted after
   * the same predecessor, they are sorted by UID (larger siteId first),
   * preserving a total order.
   *
   * @param {Object} doc — RGA document
   * @param {Object} op  — { type:'insert', afterUID, uid, char }
   * @returns {number|null} character offset in visible text, or null if duplicate
   */
  function rgaInsert(doc, op) {
    const { afterUID, uid, char } = op;

    // Idempotency: skip if atom already exists
    if (doc.atomMap.has(_uidKey(uid))) return null;

    // Find the 'after' atom
    let after = doc.atomMap.get(_uidKey(afterUID));
    if (!after) {
      // Causality buffer will re-apply when predecessor arrives
      return null;
    }

    // Total order tie-breaking for concurrent inserts:
    // Walk forward past any atoms with higher-priority UID
    let pos = after;
    while (pos.next && _cmpUID(pos.next.uid, uid) < 0) {
      // pos.next has higher priority (larger siteId), skip past it
      pos = pos.next;
    }

    // Insert new atom after 'pos'
    const newAtom = { uid, char, deleted: false, next: pos.next, prev: pos };
    if (pos.next) pos.next.prev = newAtom;
    pos.next = newAtom;

    doc.atomMap.set(_uidKey(uid), newAtom);
    doc.length++;

    // Return visible offset of inserted character
    return _visibleOffset(doc, newAtom);
  }

  /**
   * Apply a Delete operation to the RGA document.
   * Tombstone the atom — it remains in the list but is invisible.
   *
   * @param {Object} doc
   * @param {Object} op — { type:'delete', uid }
   * @returns {number|null} offset in visible text before deletion, or null
   */
  function rgaDelete(doc, op) {
    const atom = doc.atomMap.get(_uidKey(op.uid));
    if (!atom || atom.deleted) return null;
    const offset = _visibleOffset(doc, atom);
    atom.deleted = true;
    doc.length--;
    return offset;
  }

  /**
   * Compute the visible (non-tombstoned) character offset of an atom.
   */
  function _visibleOffset(doc, target) {
    let offset = 0;
    let cur = doc.head.next;
    while (cur && cur !== target) {
      if (!cur.deleted) offset++;
      cur = cur.next;
    }
    return offset;
  }

  /**
   * Render the RGA document to a string.
   * O(n) traversal, ignoring tombstones.
   */
  function rgaToString(doc) {
    let text = '';
    let cur = doc.head.next;
    while (cur) {
      if (!cur.deleted) text += cur.char;
      cur = cur.next;
    }
    return text;
  }

  /**
   * Find the atom at a given visible offset in the document.
   * Returns the atom, or null if offset is out of range.
   */
  function _atomAtOffset(doc, offset) {
    let count = 0;
    let cur = doc.head.next;
    while (cur) {
      if (!cur.deleted) {
        if (count === offset) return cur;
        count++;
      }
      cur = cur.next;
    }
    return null;
  }

  /**
   * Find the UID of the atom immediately before a given visible offset.
   * Returns UID_HEAD if offset === 0 (insert at beginning).
   */
  function _uidBefore(doc, offset) {
    if (offset === 0) return UID_HEAD;
    const atom = _atomAtOffset(doc, offset - 1);
    return atom ? atom.uid : UID_HEAD;
  }

  /**
   * Generate Insert operations for a range of text inserted at a given offset.
   * Returns array of ops ordered by position.
   *
   * @param {Object} doc
   * @param {string} siteId
   * @param {number} startSeq — starting sequence number
   * @param {number} offset — insertion offset in visible text
   * @param {string} text — the inserted string
   * @returns {{ ops: Object[], nextSeq: number }}
   */
  function genInserts(doc, siteId, startSeq, offset, text) {
    const ops = [];
    let seq = startSeq;
    let afterUID = _uidBefore(doc, offset);

    for (let i = 0; i < text.length; i++) {
      const uid = { siteId, seq: seq++ };
      const op = { type: 'insert', afterUID, uid, char: text[i] };
      ops.push(op);
      // Each subsequent char is inserted after the previous
      afterUID = uid;
    }
    return { ops, nextSeq: seq };
  }

  /**
   * Generate Delete operations for a range [offset, offset+count).
   *
   * @param {Object} doc
   * @param {number} offset — start of deletion in visible text
   * @param {number} count — number of characters to delete
   * @returns {Object[]} array of delete ops
   */
  function genDeletes(doc, offset, count) {
    const ops = [];
    let remaining = count;
    let cur = doc.head.next;
    let visIdx = 0;

    while (cur && remaining > 0) {
      if (!cur.deleted) {
        if (visIdx >= offset) {
          ops.push({ type: 'delete', uid: cur.uid });
          remaining--;
        }
        visIdx++;
      }
      cur = cur.next;
    }
    return ops;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §2 — AWARENESS PROTOCOL (cursor positions, user presence)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Awareness is a lightweight, non-CRDT mechanism for ephemeral state:
  // cursor position, selection, user name, color, active file, status.
  //
  // Each peer broadcasts their awareness state at most every 50ms.
  // Last-writer-wins per siteId — no conflict resolution needed.
  //
  // Awareness state per user:
  //   { siteId, name, color, cursor: { line, column }, selection, file, online, lastSeen }
  //
  // If a peer's awareness is not updated within 30s, they are marked offline.
  // ═══════════════════════════════════════════════════════════════════════════

  const AWARENESS_TIMEOUT_MS = 30000;
  const AWARENESS_THROTTLE_MS = 50;

  const PEER_COLORS = [
    '#ff6b9d', '#c77dff', '#7b2fff', '#48cae4', '#f77f00',
    '#e63946', '#52b788', '#ffd166', '#06d6a0', '#ef476f',
  ];

  /** Local awareness state */
  let _localAwareness = {
    siteId: null,
    name: 'Unknown',
    color: null,
    cursor: { line: 1, column: 1 },
    selection: null,
    file: null,
    online: true,
    lastSeen: Date.now(),
  };

  /** All peers' awareness states: Map<siteId, awarenessState> */
  const _peerAwareness = new Map();

  /** Throttle handle for broadcasting awareness */
  let _awarenessThrottle = null;

  /**
   * Update local awareness and broadcast to peers.
   */
  function updateAwareness(partial) {
    Object.assign(_localAwareness, partial, { lastSeen: Date.now() });

    if (_awarenessThrottle) return;
    _awarenessThrottle = setTimeout(() => {
      _awarenessThrottle = null;
      _broadcastAwareness();
    }, AWARENESS_THROTTLE_MS);
  }

  /**
   * Process awareness update from a remote peer.
   */
  function _receiveAwareness(state) {
    if (state.siteId === _localAwareness.siteId) return;
    _peerAwareness.set(state.siteId, { ...state, lastSeen: Date.now() });
    _updateCursorDecorations();
    _updatePeerListUI();
  }

  /**
   * Prune peers that haven't sent awareness within timeout.
   */
  function _pruneOfflinePeers() {
    const now = Date.now();
    for (const [siteId, state] of _peerAwareness.entries()) {
      if (now - state.lastSeen > AWARENESS_TIMEOUT_MS) {
        _peerAwareness.delete(siteId);
        _removeRemoteCursor(siteId);
        _log(`Peer disconnected: ${state.name} (${siteId.substring(0, 8)})`);
      }
    }
    _updatePeerListUI();
  }

  setInterval(_pruneOfflinePeers, 5000);


  // ═══════════════════════════════════════════════════════════════════════════
  // §3 — VECTOR CLOCK & CAUSALITY BUFFER
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Vector clock vc: Map<siteId, seqNumber>
  //
  // An operation op from site s with clock {s:n} is causally ready iff:
  //   vc[s] === n - 1  (we've seen exactly the previous op from s)
  //   AND ∀ other site t: vc[t] >= op.vc[t]  (we've seen all deps)
  //
  // Ops that are not yet causally ready are buffered and retried
  // whenever a new op is applied.
  // ═══════════════════════════════════════════════════════════════════════════

  /** Local vector clock: Map<siteId, seq> */
  const _vectorClock = new Map();

  /** Causality buffer: ops waiting for their dependencies */
  const _causalBuffer = [];

  function _vcGet(siteId) { return _vectorClock.get(siteId) || 0; }

  function _vcIncrement(siteId) {
    _vectorClock.set(siteId, (_vectorClock.get(siteId) || 0) + 1);
  }

  /**
   * Check if an operation is causally ready to apply.
   * @param {Object} op — remote op with op.vc vector clock snapshot
   */
  function _isCausallyReady(op) {
    if (!op.vc) return true;  // no vector clock info → apply immediately
    for (const [site, seq] of Object.entries(op.vc)) {
      const localSeq = _vcGet(site);
      if (site === op.siteId) {
        // Must have seen exactly seq-1 from this site
        if (localSeq !== seq - 1) return false;
      } else {
        // Must have seen at least seq from other sites
        if (localSeq < seq) return false;
      }
    }
    return true;
  }

  /**
   * Apply a remote operation, respecting causality.
   * Buffers op if dependencies are not yet satisfied.
   */
  function _applyRemoteOpWithCausality(op) {
    if (_isCausallyReady(op)) {
      _applyRemoteOp(op);
      _vcIncrement(op.siteId);
      // Drain buffer
      let drained;
      do {
        drained = false;
        for (let i = _causalBuffer.length - 1; i >= 0; i--) {
          if (_isCausallyReady(_causalBuffer[i])) {
            const buffered = _causalBuffer.splice(i, 1)[0];
            _applyRemoteOp(buffered);
            _vcIncrement(buffered.siteId);
            drained = true;
          }
        }
      } while (drained);
    } else {
      _causalBuffer.push(op);
      _log(`Buffered op (causality not ready): ${op.type} from ${op.siteId?.substring(0, 8)}`);
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §4 — TRANSPORT LAYER (WebSocket + BroadcastChannel)
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Primary: WebSocket client connecting to `ws://localhost:3001`
  //   Protocol: newline-delimited JSON messages
  //   Message types: join, op, awareness, chat, sync-request, sync-state
  //
  // Fallback: BroadcastChannel("synbio-collab")
  //   Same origin (same Electron window group) — no server needed.
  //   Perfect for multi-window same-machine collaboration.
  //
  // On connection:
  //   1. Send { type:'join', siteId, name, roomId }
  //   2. Server responds { type:'sync-state', doc: serializedDoc, peers: [...] }
  //   3. Exchange ops as { type:'op', siteId, vc, ops:[...] }
  //
  // Op batching: ops from the same edit are sent as a single message
  //   to reduce roundtrips.
  // ═══════════════════════════════════════════════════════════════════════════

  const DEFAULT_WS_URL = 'ws://localhost:3001';
  const RECONNECT_DELAY_MS = [1000, 2000, 5000, 10000, 30000];
  const CHAT_STORAGE_LIMIT = 200;

  let _ws = null;
  let _broadcastChannel = null;
  let _transport = 'offline';   // 'websocket' | 'broadcast' | 'offline'
  let _reconnectAttempt = 0;
  let _reconnectTimer = null;
  let _roomId = 'default';
  let _preferredWsUrl = DEFAULT_WS_URL;
  let _sessionState = 'offline'; // 'offline' | 'connecting' | 'online'
  let _opQueue = [];             // ops buffered while disconnected
  let _sessionHydrated = false;
  let _activeChatLoadToken = 0;

  function _hasDesktopCollabStore() {
    return Boolean(
      window.synbio?.collaborationGetSession
      && window.synbio?.collaborationSaveSession
      && window.synbio?.collaborationGetRoomState
      && window.synbio?.collaborationSaveRoomState
    );
  }

  function _normalizeRoomId(roomId) {
    return typeof roomId === 'string' && roomId.trim() ? roomId.trim() : 'default';
  }

  function _normalizeWsUrl(wsUrl) {
    return typeof wsUrl === 'string' && wsUrl.trim() ? wsUrl.trim() : DEFAULT_WS_URL;
  }

  function _serializeChatMessages(messages = _chatMessages) {
    return messages.slice(-CHAT_STORAGE_LIMIT).map(m => ({
      ...m,
      reactions: Object.fromEntries(Object.entries(m.reactions || {}).map(([k, v]) => [k, [...v]])),
    }));
  }

  function _deserializeChatMessages(messages = []) {
    return messages.map(m => ({
      ...m,
      reactions: Object.fromEntries(Object.entries(m.reactions || {}).map(([k, v]) => [k, new Set(v)])),
    }));
  }

  function _setChatMessages(messages) {
    _chatMessages = messages;
    if (!_panel) return;
    const container = _panel.querySelector('#collab-chat-messages');
    if (!container) return;
    container.innerHTML = '';
    if (_chatMessages.length === 0) {
      container.innerHTML = '<p class="collab-muted collab-chat-empty">Sin mensajes aún. Di hola 👋</p>';
      return;
    }
    _chatMessages.forEach(m => _renderChatMessage(m, m.siteId === _localAwareness.siteId));
  }

  async function _saveSession() {
    const payload = {
      siteId: _localAwareness.siteId,
      name: _localAwareness.name,
      color: _localAwareness.color,
      lastRoomId: _roomId,
      lastWsUrl: _preferredWsUrl,
    };

    try {
      localStorage.setItem('synbio-collab-session', JSON.stringify(payload));
    } catch {}

    if (_hasDesktopCollabStore()) {
      try {
        await window.synbio.collaborationSaveSession(payload);
      } catch (error) {
        _log(`Desktop session persistence failed: ${error.message}`);
      }
    }

    return payload;
  }

  async function _loadSession() {
    let stored = {};

    if (_hasDesktopCollabStore()) {
      try {
        const result = await window.synbio.collaborationGetSession();
        if (result?.success && result.session) stored = result.session;
      } catch (error) {
        _log(`Desktop session load failed: ${error.message}`);
      }
    }

    if (!stored.siteId) {
      try {
        stored = JSON.parse(localStorage.getItem('synbio-collab-session') || '{}');
      } catch {
        stored = {};
      }
    }

    return stored || {};
  }

  async function _saveRoomState(roomId, roomStatePatch = {}) {
    const normalizedRoomId = _normalizeRoomId(roomId);
    const payload = {
      wsUrl: _normalizeWsUrl(roomStatePatch.wsUrl || _preferredWsUrl),
      transport: roomStatePatch.transport || _transport,
      lastConnectedAt: roomStatePatch.lastConnectedAt || null,
      chat: roomStatePatch.chat || _serializeChatMessages(),
    };

    try {
      sessionStorage.setItem(`synbio-chat-${normalizedRoomId}`, JSON.stringify(payload.chat));
    } catch {}

    if (_hasDesktopCollabStore()) {
      try {
        await window.synbio.collaborationSaveRoomState(normalizedRoomId, payload);
      } catch (error) {
        _log(`Desktop room persistence failed: ${error.message}`);
      }
    }

    return payload;
  }

  async function _loadRoomState(roomId) {
    const normalizedRoomId = _normalizeRoomId(roomId);
    let roomState = null;

    if (_hasDesktopCollabStore()) {
      try {
        const result = await window.synbio.collaborationGetRoomState(normalizedRoomId);
        if (result?.success && result.roomState) roomState = result.roomState;
      } catch (error) {
        _log(`Desktop room load failed: ${error.message}`);
      }
    }

    if (!roomState) {
      try {
        const raw = sessionStorage.getItem(`synbio-chat-${normalizedRoomId}`);
        roomState = {
          roomId: normalizedRoomId,
          wsUrl: _preferredWsUrl,
          transport: 'offline',
          chat: raw ? JSON.parse(raw) : [],
        };
      } catch {
        roomState = { roomId: normalizedRoomId, wsUrl: _preferredWsUrl, transport: 'offline', chat: [] };
      }
    }

    return roomState;
  }

  /**
   * Connect to collaborative session.
   * Tries WebSocket first, falls back to BroadcastChannel.
   *
   * @param {string} roomId — collaboration room / session ID
   * @param {string} wsUrl — WebSocket server URL (default: ws://localhost:3001)
   */
  async function connect(roomId, wsUrl) {
    const nextRoomId = _normalizeRoomId(roomId);
    const nextWsUrl = _normalizeWsUrl(wsUrl);

    if (_ws || _broadcastChannel || _sessionState === 'connecting') {
      disconnect({ silent: true });
    }

    _roomId = nextRoomId;
    _preferredWsUrl = nextWsUrl;
    _peerAwareness.clear();
    _updatePeerListUI();
    _updateConnectionFieldsUI();
    await _saveSession();
    await _loadChatFromSession(_roomId);

    _sessionState = 'connecting';
    _updateSessionStatusUI('connecting');

    _log(`Connecting to room "${_roomId}" via ${nextWsUrl}…`);

    // Try WebSocket
    try {
      const targetRoomId = _roomId;
      const targetWsUrl = _preferredWsUrl;
      let wsOpened = false;
      let fallbackActivated = false;

      _ws = new WebSocket(targetWsUrl);
      _ws.binaryType = 'arraybuffer';

      _ws.onopen = () => {
        wsOpened = true;
        _transport = 'websocket';
        _sessionState = 'online';
        _reconnectAttempt = 0;
        _log(`WebSocket connected (${targetWsUrl})`);
        _updateSessionStatusUI('online');
        _saveSession();
        _saveRoomState(targetRoomId, {
          wsUrl: targetWsUrl,
          transport: 'websocket',
          lastConnectedAt: Date.now(),
        });

        // Join room
        _wsSend({ type: 'join', siteId: _localAwareness.siteId, name: _localAwareness.name, roomId: targetRoomId });
        // Request full state sync
        _wsSend({ type: 'sync-request', siteId: _localAwareness.siteId });
        // Broadcast initial awareness
        _broadcastAwareness();
        // Flush op queue
        _flushOpQueue();
      };

      _ws.onmessage = e => {
        try {
          const msg = JSON.parse(typeof e.data === 'string' ? e.data : new TextDecoder().decode(e.data));
          _handleMessage(msg);
        } catch (err) {
          _log(`WebSocket parse error: ${err.message}`);
        }
      };

      _ws.onclose = () => {
        _ws = null;
        _transport = 'offline';
        _sessionState = 'offline';
        _updateSessionStatusUI('offline');
        if (fallbackActivated) return;
        _log('WebSocket disconnected. Reconnecting…');
        _scheduleReconnect(targetWsUrl);
      };

      _ws.onerror = () => {
        if (wsOpened) return;
        fallbackActivated = true;
        if (_ws) {
          _ws.onclose = null;
          try { _ws.close(); } catch {}
          _ws = null;
        }
        _log('WebSocket unavailable. Falling back to BroadcastChannel…');
        _initBroadcastChannel(targetRoomId, targetWsUrl);
      };
    } catch {
      _initBroadcastChannel(_roomId, _preferredWsUrl);
    }
  }

  function _initBroadcastChannel(roomId = _roomId, wsUrl = _preferredWsUrl) {
    if (!('BroadcastChannel' in window)) {
      _transport = 'offline';
      _sessionState = 'offline';
      _updateSessionStatusUI('offline');
      _log('BroadcastChannel not supported. Running in offline mode.');
      return;
    }

    if (_broadcastChannel) {
      try { _broadcastChannel.close(); } catch {}
    }

    _broadcastChannel = new BroadcastChannel(`synbio-collab-${roomId}`);
    _transport = 'broadcast';
    _sessionState = 'online';
    _updateSessionStatusUI('broadcast');
    _log(`BroadcastChannel active (room: synbio-collab-${roomId})`);
    _saveSession();
    _saveRoomState(roomId, {
      wsUrl,
      transport: 'broadcast',
      lastConnectedAt: Date.now(),
    });

    _broadcastChannel.onmessage = e => {
      try { _handleMessage(e.data); } catch {}
    };

    _broadcastAwareness();
    _flushOpQueue();
  }

  function _wsSend(msg) {
    if (_ws && _ws.readyState === WebSocket.OPEN) {
      _ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }

  function _bcSend(msg) {
    if (_broadcastChannel) {
      _broadcastChannel.postMessage(msg);
      return true;
    }
    return false;
  }

  function _send(msg) {
    if (!_wsSend(msg)) _bcSend(msg);
  }

  function _flushOpQueue() {
    while (_opQueue.length > 0) {
      _send(_opQueue.shift());
    }
  }

  function _scheduleReconnect(wsUrl) {
    if (_reconnectTimer) return;
    const delay = RECONNECT_DELAY_MS[Math.min(_reconnectAttempt, RECONNECT_DELAY_MS.length - 1)];
    _reconnectAttempt++;
    _reconnectTimer = setTimeout(() => {
      _reconnectTimer = null;
      if (_sessionState !== 'online' && !_broadcastChannel) connect(_roomId, wsUrl);
    }, delay);
  }

  function disconnect(options = {}) {
    if (_reconnectTimer) { clearTimeout(_reconnectTimer); _reconnectTimer = null; }
    if (_ws) { _ws.onclose = null; _ws.close(); _ws = null; }
    if (_broadcastChannel) { _broadcastChannel.close(); _broadcastChannel = null; }
    _peerAwareness.clear();
    _updatePeerListUI();
    _transport = 'offline';
    _sessionState = 'offline';
    _updateSessionStatusUI('offline');
    _saveSession();
    _saveRoomState(_roomId, { wsUrl: _preferredWsUrl, transport: 'offline' });
    if (!options.silent) _log('Disconnected from collaborative session');
  }

  /**
   * Broadcast local awareness state to all peers.
   */
  function _broadcastAwareness() {
    _send({ type: 'awareness', state: { ..._localAwareness } });
  }

  /**
   * Broadcast a batch of CRDT ops to all peers.
   */
  function _broadcastOps(ops) {
    const msg = {
      type: 'op',
      siteId: _localAwareness.siteId,
      vc: Object.fromEntries(_vectorClock),
      ops,
    };
    if (_transport === 'offline') {
      _opQueue.push(msg);
    } else {
      _send(msg);
    }
  }

  /**
   * Route incoming messages to appropriate handlers.
   */
  function _handleMessage(msg) {
    if (!msg || !msg.type) return;
    switch (msg.type) {
      case 'op':
        if (msg.siteId !== _localAwareness.siteId) {
          _applyRemoteOpWithCausality(msg);
        }
        break;
      case 'awareness':
        if (msg.state) _receiveAwareness(msg.state);
        break;
      case 'chat':
        if (msg.siteId !== _localAwareness.siteId) _receiveChatMessage(msg);
        break;
      case 'reaction':
        _receiveReaction(msg);
        break;
      case 'sync-state':
        _handleSyncState(msg);
        break;
      case 'sync-request':
        // If we have doc state, send it
        if (_doc) {
          _send({
            type: 'sync-state',
            targetSiteId: msg.siteId,
            serializedDoc: _serializeDoc(_doc),
          });
        }
        break;
      case 'peer-list':
        if (msg.peers) msg.peers.forEach(p => _receiveAwareness(p));
        break;
      default: break;
    }
  }

  /**
   * Handle full document sync from server on join.
   */
  function _handleSyncState(msg) {
    if (msg.targetSiteId && msg.targetSiteId !== _localAwareness.siteId) return;
    if (!msg.serializedDoc) return;

    _log('Received full document state from server');
    _doc = _deserializeDoc(msg.serializedDoc);

    // Apply to Monaco without triggering local CRDT ops
    const editor = window._synbioState?.editor;
    if (editor && _doc) {
      _suppressLocalChange = true;
      const model = editor.getModel();
      if (model) {
        model.setValue(rgaToString(_doc));
      }
      _suppressLocalChange = false;
    }
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §5 — MONACO INTEGRATION
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Hooks into Monaco's onDidChangeContent to intercept local edits,
  // generates CRDT ops, and broadcasts them.
  //
  // For remote ops: translates CRDT insert/delete → Monaco EditOperation
  // and applies them via model.applyEdits() without triggering local handler.
  //
  // Remote cursors are rendered as Monaco IContentWidget instances:
  //   - A vertical blinking bar + nametag at the cursor position
  //   - Color-coded per user
  //   - Disappears after AWARENESS_TIMEOUT_MS
  //
  // Selection highlights: model.deltaDecorations() with per-user CSS classes.
  // ═══════════════════════════════════════════════════════════════════════════

  let _doc = null;
  let _localSeq = 1;
  let _suppressLocalChange = false;
  let _changeDisposable = null;
  let _cursorDisposable = null;
  let _selectionDisposable = null;
  let _remoteDecorations = new Map();  // siteId → decorationIds[]
  let _remoteCursorWidgets = new Map(); // siteId → IContentWidget

  /**
   * Initialize the CRDT doc from the current Monaco editor content
   * and attach change listeners.
   *
   * @param {Object} editor — Monaco editor instance
   */
  function attachToEditor(editor) {
    if (!editor) return;

    _doc = createDoc();

    // Bootstrap CRDT doc from current editor content
    const currentText = editor.getModel()?.getValue() || '';
    if (currentText.length > 0) {
      _bootstrapDoc(currentText);
    }

    // ── Listen to local content changes ──
    _changeDisposable?.dispose();
    _changeDisposable = editor.getModel()?.onDidChangeContent(e => {
      if (_suppressLocalChange) return;
      _handleLocalChange(e);
    });

    // ── Listen to cursor changes for awareness ──
    _cursorDisposable?.dispose();
    _cursorDisposable = editor.onDidChangeCursorPosition(e => {
      updateAwareness({
        cursor: { line: e.position.lineNumber, column: e.position.column },
        file: window._synbioState?.activeFile?.name || null,
      });
    });

    // ── Listen to selection changes ──
    _selectionDisposable?.dispose();
    _selectionDisposable = editor.onDidChangeCursorSelection(e => {
      const sel = e.selection;
      updateAwareness({
        selection: {
          startLine: sel.startLineNumber, startCol: sel.startColumn,
          endLine: sel.endLineNumber, endCol: sel.endColumn,
        },
      });
    });

    _log('Attached to Monaco editor');
  }

  /**
   * Bootstrap CRDT doc from a text string (bulk insert for initial sync).
   * Creates atoms for each character linked to the local siteId.
   */
  function _bootstrapDoc(text) {
    _doc = createDoc();
    let afterUID = UID_HEAD;
    for (let i = 0; i < text.length; i++) {
      const uid = { siteId: _localAwareness.siteId, seq: _localSeq++ };
      const op = { type: 'insert', afterUID, uid, char: text[i] };
      rgaInsert(_doc, op);
      afterUID = uid;
    }
    // Sync vector clock
    _vectorClock.set(_localAwareness.siteId, _localSeq - 1);
  }

  /**
   * Handle local content change event from Monaco.
   * Translates Monaco IModelContentChange[] → CRDT ops → broadcast.
   */
  function _handleLocalChange(event) {
    if (!_doc) return;

    const allOps = [];

    for (const change of event.changes) {
      const { text, rangeOffset, rangeLength } = change;

      // Delete first (if replacing)
      if (rangeLength > 0) {
        const delOps = genDeletes(_doc, rangeOffset, rangeLength);
        for (const op of delOps) {
          rgaDelete(_doc, op);
          allOps.push(op);
        }
      }

      // Insert new text
      if (text.length > 0) {
        const { ops, nextSeq } = genInserts(_doc, _localAwareness.siteId, _localSeq, rangeOffset, text);
        _localSeq = nextSeq;
        for (const op of ops) {
          rgaInsert(_doc, op);
          allOps.push(op);
        }
      }
    }

    // Update local vector clock
    _vectorClock.set(_localAwareness.siteId, _localSeq - 1);

    if (allOps.length > 0) {
      _broadcastOps(allOps);
    }
  }

  /**
   * Apply a remote operation batch to the local CRDT and Monaco model.
   *
   * @param {Object} msg — { siteId, vc, ops }
   */
  function _applyRemoteOp(msg) {
    if (!_doc) return;
    const editor = window._synbioState?.editor;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    // Collect Monaco edits to apply
    const monacoEdits = [];

    for (const op of msg.ops) {
      if (op.type === 'insert') {
        const offset = rgaInsert(_doc, op);
        if (offset !== null) {
          const pos = model.getPositionAt(offset);
          monacoEdits.push({
            range: new monaco.Range(pos.lineNumber, pos.column, pos.lineNumber, pos.column),
            text: op.char,
            forceMoveMarkers: true,
          });
        }
      } else if (op.type === 'delete') {
        const offset = rgaDelete(_doc, op);
        if (offset !== null) {
          const startPos = model.getPositionAt(offset);
          const endPos = model.getPositionAt(offset + 1);
          monacoEdits.push({
            range: new monaco.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column),
            text: '',
            forceMoveMarkers: true,
          });
        }
      }
    }

    if (monacoEdits.length > 0) {
      _suppressLocalChange = true;
      try {
        model.applyEdits(monacoEdits);
      } finally {
        _suppressLocalChange = false;
      }
    }

    // Show activity notification
    const peer = _peerAwareness.get(msg.siteId);
    if (peer) {
      _addActivityEntry(peer.name, peer.color, msg.ops.length, msg.ops[0]?.type);
    }
  }

  /**
   * Update all remote cursor decorations and widgets in Monaco.
   */
  function _updateCursorDecorations() {
    const editor = window._synbioState?.editor;
    if (!editor) return;
    const model = editor.getModel();
    if (!model) return;

    for (const [siteId, awareness] of _peerAwareness.entries()) {
      if (!awareness.cursor) continue;

      // ── Cursor widget (blinking bar + nametag) ──
      _updateRemoteCursorWidget(editor, siteId, awareness);

      // ── Selection decoration ──
      if (awareness.selection) {
        _updateRemoteSelection(editor, model, siteId, awareness);
      }
    }
  }

  /**
   * Create or update a remote cursor IContentWidget.
   */
  function _updateRemoteCursorWidget(editor, siteId, awareness) {
    const { cursor, name, color } = awareness;
    if (!cursor) return;

    // Remove existing
    _removeRemoteCursor(siteId);

    const domNode = document.createElement('div');
    domNode.className = 'collab-cursor-widget';
    domNode.setAttribute('data-site', siteId);
    domNode.innerHTML = `
      <div class="collab-cursor-bar" style="border-left-color:${color};"></div>
      <div class="collab-cursor-label" style="background:${color};">${_escapeHTML(name)}</div>
    `;

    const widget = {
      getId: () => `remote-cursor-${siteId}`,
      getDomNode: () => domNode,
      getPosition: () => ({
        position: { lineNumber: cursor.line, column: cursor.column },
        preference: [monaco.editor.ContentWidgetPositionPreference.EXACT],
      }),
    };

    editor.addContentWidget(widget);
    _remoteCursorWidgets.set(siteId, { widget, editor });
  }

  /**
   * Remove a remote cursor widget by siteId.
   */
  function _removeRemoteCursor(siteId) {
    const existing = _remoteCursorWidgets.get(siteId);
    if (existing) {
      try { existing.editor.removeContentWidget(existing.widget); } catch {}
      _remoteCursorWidgets.delete(siteId);
    }
    // Also remove selection decoration
    const editor = window._synbioState?.editor;
    const model = editor?.getModel();
    if (model && _remoteDecorations.has(siteId)) {
      model.deltaDecorations(_remoteDecorations.get(siteId), []);
      _remoteDecorations.delete(siteId);
    }
  }

  /**
   * Update remote selection highlight for a peer.
   */
  function _updateRemoteSelection(editor, model, siteId, awareness) {
    const sel = awareness.selection;
    const color = awareness.color;
    const cssClass = `collab-selection-${_safeCSSId(siteId)}`;

    // Inject dynamic CSS for this user's selection color if needed
    _injectSelectionCSS(siteId, color, cssClass);

    const decorations = [{
      range: new monaco.Range(sel.startLine, sel.startCol, sel.endLine, sel.endCol),
      options: {
        className: cssClass,
        stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
      },
    }];

    const oldDecorations = _remoteDecorations.get(siteId) || [];
    const newDecorations = model.deltaDecorations(oldDecorations, decorations);
    _remoteDecorations.set(siteId, newDecorations);
  }

  /** Per-user selection CSS injection (once per user) */
  const _injectedSelectionCSS = new Set();
  function _injectSelectionCSS(siteId, color, cssClass) {
    if (_injectedSelectionCSS.has(siteId)) return;
    _injectedSelectionCSS.add(siteId);
    const rgba = _hexToRGBA(color, 0.25);
    const style = document.createElement('style');
    style.textContent = `.${cssClass} { background: ${rgba}; }`;
    document.head.appendChild(style);
  }

  function _hexToRGBA(hex, alpha) {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function _safeCSSId(s) { return s.replace(/[^a-zA-Z0-9]/g, '_'); }
  function _escapeHTML(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }


  // ═══════════════════════════════════════════════════════════════════════════
  // §6 — BIO-CONTEXT CHAT
  // ═══════════════════════════════════════════════════════════════════════════
  //
  // Real-time chat with biological context awareness:
  //   - Messages anchored to code regions (line:column)
  //   - Auto-detection of biological operations in edits:
  //       codon change, promoter edit, gene insert, primer modification
  //   - Visual diff preview attached to message when edit triggers it
  //   - Threaded replies
  //   - Emoji reactions
  //   - @mention with user selection
  //
  // Bio annotations:
  //   When a user makes a significant edit (codon change, sequence insert),
  //   the engine generates a context annotation.
  //   Example: "Changed codon 42: TTA → TTG (Leu → Leu, silent mutation)"
  //            "Inserted promoter: J23119 (constitutive, strength: 1.0)"
  //
  // Persistence: messages stored in sessionStorage keyed by roomId.
  // ═══════════════════════════════════════════════════════════════════════════

  let _chatMessages = []; // { id, siteId, name, color, text, ts, anchor, bioAnnotation, replyTo, reactions }

  const BIO_CHANGE_PATTERNS = [
    { test: /\b(ATG|TTG|TTA|CTG|CTA|GTG|ACG|AAG|AGG|CAG|GAG|CGG|TGG|AAT|GAT|TAT|CAT|ATA|ACA|AAA|AGA|CAA|GAA|TCA|CCA|GCA|GGA|TGA|TAA|TGT|CAT|CGT|GGT|AGT|ACT|AAT|GAT|TAT|CAT)\s*→\s*([ATGC]{3})/i, label: 'codon_change' },
    { test: /\bpromoter\b/i, label: 'promoter_edit' },
    { test: /\bgene\s+\w+\b/i, label: 'gene_insert' },
    { test: /\bprimer\b/i, label: 'primer_change' },
    { test: /\bsequence\b/i, label: 'sequence_edit' },
    { test: /\bplasmid\b/i, label: 'plasmid_edit' },
    { test: /\bkill_switch\b/i, label: 'biosafety_edit' },
  ];

  const BIO_ICONS = {
    codon_change:   '🧬',
    promoter_edit:  '📢',
    gene_insert:    '🔬',
    primer_change:  '🪡',
    sequence_edit:  '🔤',
    plasmid_edit:   '⭕',
    biosafety_edit: '⚠️',
  };

  /**
   * Generate a biological context annotation for a text diff.
   */
  function _bioAnnotation(oldText, newText, line) {
    const combined = (oldText + ' ' + newText);
    for (const { test, label } of BIO_CHANGE_PATTERNS) {
      if (test.test(combined)) {
        return { label, icon: BIO_ICONS[label], line };
      }
    }
    return null;
  }

  /**
   * Send a chat message.
   *
   * @param {string} text — message text
   * @param {Object} opts — { anchor, bioAnnotation, replyTo }
   */
  function sendChatMessage(text, opts = {}) {
    const editor = window._synbioState?.editor;
    const pos = editor?.getPosition();

    const msg = {
      id: `${_localAwareness.siteId}:${Date.now()}`,
      siteId: _localAwareness.siteId,
      name: _localAwareness.name,
      color: _localAwareness.color,
      text: text.trim(),
      ts: Date.now(),
      anchor: opts.anchor || (pos ? { line: pos.lineNumber, col: pos.column } : null),
      bioAnnotation: opts.bioAnnotation || null,
      replyTo: opts.replyTo || null,
      reactions: {},
    };

    _chatMessages.push(msg);
    _renderChatMessage(msg, true);
    _saveChatToSession();

    _send({ type: 'chat', ...msg });
  }

  function _receiveChatMessage(msg) {
    const existing = _chatMessages.find(m => m.id === msg.id);
    if (existing) return; // deduplicate
    _chatMessages.push(msg);
    _renderChatMessage(msg, false);
    _saveChatToSession();
    _showChatNotification(msg);
  }

  /**
   * Add an emoji reaction to a message.
   */
  function reactToMessage(messageId, emoji) {
    const msg = _chatMessages.find(m => m.id === messageId);
    if (!msg) return;
    if (!msg.reactions[emoji]) msg.reactions[emoji] = new Set();
    const toggle = msg.reactions[emoji];
    if (toggle.has(_localAwareness.siteId)) toggle.delete(_localAwareness.siteId);
    else toggle.add(_localAwareness.siteId);
    _updateMessageReactions(messageId, msg.reactions);
    _saveChatToSession();
    _send({ type: 'reaction', messageId, emoji, siteId: _localAwareness.siteId });
  }

  function _receiveReaction(msg) {
    const chatMessage = _chatMessages.find(m => m.id === msg.messageId);
    if (!chatMessage || !msg.emoji || !msg.siteId) return;
    if (!chatMessage.reactions[msg.emoji]) chatMessage.reactions[msg.emoji] = new Set();
    const bucket = chatMessage.reactions[msg.emoji];
    if (bucket.has(msg.siteId)) bucket.delete(msg.siteId);
    else bucket.add(msg.siteId);
    _updateMessageReactions(msg.messageId, chatMessage.reactions);
    _saveChatToSession();
  }

  function _saveChatToSession() {
    _saveRoomState(_roomId, {
      wsUrl: _preferredWsUrl,
      transport: _transport,
      chat: _serializeChatMessages(),
    });
  }

  async function _loadChatFromSession(roomId = _roomId) {
    const normalizedRoomId = _normalizeRoomId(roomId);
    const loadToken = ++_activeChatLoadToken;
    const roomState = await _loadRoomState(normalizedRoomId);
    if (loadToken !== _activeChatLoadToken || normalizedRoomId !== _roomId) return;
    _preferredWsUrl = _normalizeWsUrl(roomState.wsUrl || _preferredWsUrl);
    _setChatMessages(_deserializeChatMessages(roomState.chat || []));
    _updateConnectionFieldsUI();
  }

  function _showChatNotification(msg) {
    const toast = document.createElement('div');
    toast.className = 'collab-toast';
    toast.style.borderLeftColor = msg.color;
    toast.innerHTML = `<strong style="color:${msg.color}">${_escapeHTML(msg.name)}</strong>: ${_escapeHTML(msg.text.substring(0, 60))}${msg.text.length > 60 ? '…' : ''}`;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add('collab-toast-show'), 10);
    setTimeout(() => { toast.classList.remove('collab-toast-show'); setTimeout(() => toast.remove(), 600); }, 4000);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §7 — SESSION & USER MANAGEMENT
  // ═══════════════════════════════════════════════════════════════════════════

  /**
   * Generate a cryptographically strong site ID.
   * Uses crypto.randomUUID() when available, fallback to timestamp+random.
   */
  function _generateSiteId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID().replace(/-/g, '').substring(0, 16);
    }
    const arr = new Uint32Array(4);
    crypto.getRandomValues(arr);
    return Array.from(arr, n => n.toString(16).padStart(8, '0')).join('').substring(0, 16);
  }

  /**
   * Initialize the local user session.
   * Restores from desktop persistence when available.
   */
  async function initSession(name) {
    const stored = await _loadSession();
    if (!_sessionHydrated) {
      _localAwareness.siteId = stored.siteId || _generateSiteId();
      _localAwareness.name = name || stored.name || `User-${_localAwareness.siteId.substring(0, 4)}`;
      _localAwareness.color = stored.color || PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];
      _roomId = _normalizeRoomId(stored.lastRoomId || _roomId);
      _preferredWsUrl = _normalizeWsUrl(stored.lastWsUrl || _preferredWsUrl);
      _sessionHydrated = true;
      _log(`Session initialized: ${_localAwareness.name} (${_localAwareness.siteId.substring(0, 8)}…)`);
    } else if (name) {
      _localAwareness.name = name;
    }

    await _saveSession();
    _updateSessionInfoUI();
    _updateConnectionFieldsUI();
    if (_panel) await _loadChatFromSession(_roomId);
    return { ..._localAwareness };
  }

  function setUserName(name) {
    _localAwareness.name = name;
    _saveSession();
    updateAwareness({ name });
    _updateSessionInfoUI();
  }

  function setUserColor(color) {
    _localAwareness.color = color;
    _saveSession();
    updateAwareness({ color });
    _updateSessionInfoUI();
  }

  /**
   * Serialize RGA doc to plain object for transport.
   */
  function _serializeDoc(doc) {
    const atoms = [];
    let cur = doc.head.next;
    while (cur) {
      atoms.push({
        uid: cur.uid,
        char: cur.char,
        deleted: cur.deleted,
        prevUID: cur.prev?.uid || null,
      });
      cur = cur.next;
    }
    return { atoms };
  }

  /**
   * Deserialize a plain-object doc back to RGA structure.
   */
  function _deserializeDoc(serialized) {
    const doc = createDoc();
    if (!serialized?.atoms) return doc;

    // Rebuild by inserting each atom after its predecessor
    for (const a of serialized.atoms) {
      const afterUID = a.prevUID || UID_HEAD;
      const op = { type: 'insert', afterUID, uid: a.uid, char: a.char };
      rgaInsert(doc, op);
      if (a.deleted) rgaDelete(doc, { type: 'delete', uid: a.uid });
    }
    return doc;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8 — PANEL UI (4 tabs: Session | Cursors | Activity | Chat)
  // ═══════════════════════════════════════════════════════════════════════════

  let _panel = null;
  let _initialized = false;
  let _activityLog = [];

  function _initPanel() {
    if (_initialized) return;
    _initialized = true;

    _panel = document.createElement('div');
    _panel.id = 'collab-panel';
    _panel.className = 'collab-panel';
    _panel.innerHTML = `
      <div class="collab-header">
        <span class="collab-title">👥 Multiplayer — Collaborative Editing</span>
        <div class="collab-toolbar">
          <span class="collab-status-badge" id="collab-status-badge">● Offline</span>
          <div class="collab-tab-group">
            <button class="collab-tab active" data-tab="session">Sesión</button>
            <button class="collab-tab" data-tab="peers">Cursores</button>
            <button class="collab-tab" data-tab="activity">Actividad</button>
            <button class="collab-tab" data-tab="chat">Chat</button>
          </div>
          <button class="collab-close" id="collab-close">✕</button>
        </div>
      </div>
      <div class="collab-body">

        <!-- ═══ Session Tab ═══ -->
        <div class="collab-tab-content active" id="collab-tc-session">
          <div class="collab-main">
            <div class="collab-section-card">
              <div class="collab-section-title">Mi identidad</div>
              <div class="collab-identity-row">
                <div class="collab-avatar" id="collab-my-avatar"></div>
                <div class="collab-identity-fields">
                  <div class="collab-field-row">
                    <label>Nombre</label>
                    <input type="text" id="collab-name-input" class="collab-input" maxlength="32" placeholder="Tu nombre…"/>
                    <button class="collab-btn collab-btn-sm" id="collab-btn-set-name">Aplicar</button>
                  </div>
                  <div class="collab-field-row">
                    <label>Color</label>
                    <div class="collab-colors" id="collab-color-picker">
                      ${PEER_COLORS.map(c => `<div class="collab-color-swatch" data-color="${c}" style="background:${c}"></div>`).join('')}
                    </div>
                  </div>
                  <div class="collab-field-row">
                    <label>Site ID</label>
                    <span class="collab-mono" id="collab-site-id"></span>
                  </div>
                </div>
              </div>
            </div>
            <div class="collab-section-card">
              <div class="collab-section-title">Conexión</div>
              <div class="collab-field-row">
                <label>Room ID</label>
                <input type="text" id="collab-room-input" class="collab-input" placeholder="default" value="default"/>
              </div>
              <div class="collab-field-row">
                <label>Servidor WS</label>
                <input type="text" id="collab-ws-input" class="collab-input" placeholder="ws://localhost:3001"/>
              </div>
              <div class="collab-conn-btns">
                <button class="collab-btn collab-btn-primary" id="collab-btn-connect">🔗 Conectar</button>
                <button class="collab-btn" id="collab-btn-disconnect" disabled>⛔ Desconectar</button>
                <button class="collab-btn collab-btn-sm" id="collab-btn-copy-room">📋 Copiar Room ID</button>
              </div>
              <div class="collab-conn-info">
                <div class="collab-kv"><span>Transporte</span><span id="collab-transport-info">—</span></div>
                <div class="collab-kv"><span>Peers</span><span id="collab-peer-count">0</span></div>
                <div class="collab-kv"><span>Ops enviados</span><span id="collab-ops-sent">0</span></div>
                <div class="collab-kv"><span>Buffer causality</span><span id="collab-buffer-size">0</span></div>
              </div>
            </div>
            <div class="collab-section-card">
              <div class="collab-section-title">Instrucciones</div>
              <div class="collab-instructions">
                <p>1. Introduce un <b>Room ID</b> compartido con tus colaboradores.</p>
                <p>2. Si hay servidor local en <code>ws://localhost:3001</code>, conecta con WebSocket (multi-máquina).</p>
                <p>3. Sin servidor, se usa <b>BroadcastChannel</b> (misma máquina, multi-ventana).</p>
                <p>4. Todos los cambios se sincronizan vía <b>RGA-CRDT</b> — sin conflictos garantizado.</p>
                <p>5. Inicia el servidor local con: <code>node collab-server.js</code></p>
              </div>
            </div>
          </div>
        </div>

        <!-- ═══ Peers Tab ═══ -->
        <div class="collab-tab-content" id="collab-tc-peers">
          <div class="collab-main">
            <div class="collab-section-card">
              <div class="collab-section-title">Colaboradores online</div>
              <div id="collab-peer-list" class="collab-peer-list">
                <p class="collab-muted">Sin colaboradores conectados.</p>
              </div>
            </div>
            <div class="collab-section-card">
              <div class="collab-section-title">Cursores visibles</div>
              <p class="collab-hint">Los cursores de cada colaborador aparecen en el editor con su nombre y color. Las selecciones se resaltan semi-transparentes.</p>
              <div class="collab-cursor-legend" id="collab-cursor-legend"></div>
            </div>
          </div>
        </div>

        <!-- ═══ Activity Tab ═══ -->
        <div class="collab-tab-content" id="collab-tc-activity">
          <div class="collab-main">
            <div class="collab-activity-toolbar">
              <button class="collab-btn collab-btn-sm" id="collab-btn-clear-activity">🗑️ Limpiar</button>
            </div>
            <div id="collab-activity-log" class="collab-activity-log">
              <p class="collab-muted">Sin actividad reciente.</p>
            </div>
          </div>
        </div>

        <!-- ═══ Chat Tab ═══ -->
        <div class="collab-tab-content" id="collab-tc-chat">
          <div class="collab-chat-container">
            <div class="collab-chat-messages" id="collab-chat-messages">
              <p class="collab-muted collab-chat-empty">Sin mensajes aún. Di hola 👋</p>
            </div>
            <div class="collab-chat-input-area">
              <div class="collab-chat-context" id="collab-chat-context"></div>
              <div class="collab-chat-row">
                <textarea id="collab-chat-input" class="collab-chat-textarea"
                  placeholder="Mensaje… (Enter para enviar, Shift+Enter nueva línea)"
                  rows="2" maxlength="2000"></textarea>
                <button class="collab-btn collab-btn-primary collab-chat-send" id="collab-chat-send">▶</button>
              </div>
              <div class="collab-chat-hints">
                <button class="collab-hint-btn" data-hint="¿Por qué cambiaste este codón?">¿Por qué este codón?</button>
                <button class="collab-hint-btn" data-hint="Este promoter es constitutivo, nivel de expresión alto.">Contexto promoter</button>
                <button class="collab-hint-btn" data-hint="Revisar secuencia — posible off-target en bp 320.">Posible off-target</button>
                <button class="collab-hint-btn" data-hint="Necesitamos ajustar el RBS para optimizar traducción.">Ajuste RBS</button>
              </div>
            </div>
          </div>
        </div>

      </div><!-- end collab-body -->
    `;

    document.querySelector('.main-content').appendChild(_panel);
    _injectCSS();
    _bindPanelEvents();
    _updateSessionInfoUI();
    _updateConnectionFieldsUI();
    _log('Collaborative engine panel initialized');
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8b — PANEL EVENT BINDINGS
  // ═══════════════════════════════════════════════════════════════════════════

  function _bindPanelEvents() {
    _panel.querySelector('#collab-close').addEventListener('click', hide);

    // ── Tabs ──
    _panel.querySelectorAll('.collab-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        _panel.querySelectorAll('.collab-tab').forEach(t => t.classList.remove('active'));
        _panel.querySelectorAll('.collab-tab-content').forEach(tc => tc.classList.remove('active'));
        tab.classList.add('active');
        _panel.querySelector(`#collab-tc-${tab.dataset.tab}`).classList.add('active');
      });
    });

    // ── Identity: set name ──
    _panel.querySelector('#collab-btn-set-name').addEventListener('click', () => {
      const name = _panel.querySelector('#collab-name-input').value.trim();
      if (name) setUserName(name);
    });
    _panel.querySelector('#collab-name-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') _panel.querySelector('#collab-btn-set-name').click();
    });

    // ── Color picker ──
    _panel.querySelector('#collab-color-picker').addEventListener('click', e => {
      const swatch = e.target.closest('.collab-color-swatch');
      if (!swatch) return;
      _panel.querySelectorAll('.collab-color-swatch').forEach(s => s.classList.remove('active'));
      swatch.classList.add('active');
      setUserColor(swatch.dataset.color);
    });

    // ── Connect ──
    _panel.querySelector('#collab-btn-connect').addEventListener('click', async () => {
      const room = _panel.querySelector('#collab-room-input').value.trim() || 'default';
      const ws = _panel.querySelector('#collab-ws-input').value.trim() || DEFAULT_WS_URL;
      const editor = window._synbioState?.editor;
      if (editor) attachToEditor(editor);
      await connect(room, ws);
    });

    // ── Disconnect ──
    _panel.querySelector('#collab-btn-disconnect').addEventListener('click', () => {
      disconnect();
    });

    // ── Copy room ID ──
    _panel.querySelector('#collab-btn-copy-room').addEventListener('click', () => {
      const room = _panel.querySelector('#collab-room-input').value || 'default';
      navigator.clipboard.writeText(room).then(() => {
        const btn = _panel.querySelector('#collab-btn-copy-room');
        const orig = btn.textContent;
        btn.textContent = '✅ Copiado'; setTimeout(() => btn.textContent = orig, 2000);
      }).catch(() => {});
    });

    // ── Activity: clear ──
    _panel.querySelector('#collab-btn-clear-activity').addEventListener('click', () => {
      _activityLog = [];
      _panel.querySelector('#collab-activity-log').innerHTML = '<p class="collab-muted">Sin actividad reciente.</p>';
    });

    // ── Chat: send ──
    _panel.querySelector('#collab-chat-send').addEventListener('click', _sendChatFromUI);
    _panel.querySelector('#collab-chat-input').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        _sendChatFromUI();
      }
    });

    // ── Chat: bio hint buttons ──
    _panel.querySelector('.collab-chat-hints').addEventListener('click', e => {
      const btn = e.target.closest('.collab-hint-btn');
      if (!btn) return;
      const ta = _panel.querySelector('#collab-chat-input');
      ta.value = btn.dataset.hint;
      ta.focus();
    });
  }

  function _sendChatFromUI() {
    const ta = _panel.querySelector('#collab-chat-input');
    const text = ta.value.trim();
    if (!text) return;
    ta.value = '';

    // Detect biological context from current cursor position
    const editor = window._synbioState?.editor;
    const model = editor?.getModel();
    const pos = editor?.getPosition();
    let bioAnnotation = null;
    if (model && pos) {
      const lineText = model.getLineContent(pos.lineNumber);
      bioAnnotation = _bioAnnotation('', lineText, pos.lineNumber);
    }

    sendChatMessage(text, { bioAnnotation });
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §8c — UI RENDER HELPERS
  // ═══════════════════════════════════════════════════════════════════════════

  function _updateSessionInfoUI() {
    if (!_panel) return;
    const siteEl = _panel.querySelector('#collab-site-id');
    if (siteEl) siteEl.textContent = _localAwareness.siteId?.substring(0, 12) + '…';

    const nameInput = _panel.querySelector('#collab-name-input');
    if (nameInput) nameInput.value = _localAwareness.name;

    // Highlight selected color
    _panel.querySelectorAll('.collab-color-swatch').forEach(s => {
      s.classList.toggle('active', s.dataset.color === _localAwareness.color);
    });

    // Update avatar
    const avatar = _panel.querySelector('#collab-my-avatar');
    if (avatar) {
      avatar.style.background = _localAwareness.color;
      avatar.style.borderColor = _localAwareness.color;
      avatar.textContent = (_localAwareness.name || '?').charAt(0).toUpperCase();
    }
  }

  function _updateConnectionFieldsUI() {
    if (!_panel) return;
    const roomInput = _panel.querySelector('#collab-room-input');
    const wsInput = _panel.querySelector('#collab-ws-input');
    const connectButton = _panel.querySelector('#collab-btn-connect');
    const disconnectButton = _panel.querySelector('#collab-btn-disconnect');
    if (roomInput) roomInput.value = _roomId;
    if (wsInput) wsInput.value = _preferredWsUrl;
    if (connectButton) connectButton.disabled = _sessionState === 'connecting' || _sessionState === 'online';
    if (disconnectButton) disconnectButton.disabled = _sessionState === 'offline';
  }

  function _updateSessionStatusUI(status) {
    const badge = _panel?.querySelector('#collab-status-badge');
    if (!badge) return;

    const cfg = {
      online:     { text: '● Online', cls: 'collab-status-online' },
      connecting: { text: '○ Conectando…', cls: 'collab-status-connecting' },
      broadcast:  { text: '◉ BroadcastChannel', cls: 'collab-status-broadcast' },
      offline:    { text: '● Offline', cls: 'collab-status-offline' },
    };
    const c = cfg[status] || cfg.offline;
    badge.textContent = c.text;
    badge.className = `collab-status-badge ${c.cls}`;

    const ti = _panel?.querySelector('#collab-transport-info');
    if (ti) ti.textContent = status === 'online' ? 'WebSocket' : status === 'broadcast' ? 'BroadcastChannel' : 'Offline';

    _updateConnectionFieldsUI();

    // Update stats
    _refreshStats();
  }

  function _refreshStats() {
    if (!_panel) return;
    const pc = _panel.querySelector('#collab-peer-count');
    if (pc) pc.textContent = _peerAwareness.size;
    const bs = _panel.querySelector('#collab-buffer-size');
    if (bs) bs.textContent = _causalBuffer.length;
  }

  let _opsSentCount = 0;
  function _incOpsSent(n) {
    _opsSentCount += n;
    const el = _panel?.querySelector('#collab-ops-sent');
    if (el) el.textContent = _opsSentCount;
  }

  function _updatePeerListUI() {
    if (!_panel) return;
    const el = _panel.querySelector('#collab-peer-list');
    if (!el) return;

    const peers = [..._peerAwareness.values()].filter(p => p.siteId !== _localAwareness.siteId);

    if (peers.length === 0) {
      el.innerHTML = '<p class="collab-muted">Sin colaboradores conectados.</p>';
    } else {
      el.innerHTML = peers.map(p => `
        <div class="collab-peer-card">
          <div class="collab-peer-avatar" style="background:${p.color};border-color:${p.color}">
            ${_escapeHTML(p.name.charAt(0).toUpperCase())}
          </div>
          <div class="collab-peer-info">
            <div class="collab-peer-name" style="color:${p.color}">${_escapeHTML(p.name)}</div>
            <div class="collab-peer-detail">Cursor: L${p.cursor?.line || '?'}:C${p.cursor?.column || '?'}</div>
            <div class="collab-peer-detail">${p.file || '—'}</div>
            <div class="collab-peer-ago">${_timeAgo(p.lastSeen)}</div>
          </div>
        </div>
      `).join('');
    }

    // Update cursor legend
    const legend = _panel.querySelector('#collab-cursor-legend');
    if (legend) {
      legend.innerHTML = peers.map(p => `
        <div class="collab-legend-item">
          <div class="collab-legend-bar" style="border-left-color:${p.color}"></div>
          <span style="color:${p.color}">${_escapeHTML(p.name)}</span>
        </div>
      `).join('');
    }

    // Update peer count badge
    const countEl = _panel?.querySelector('#collab-peer-count');
    if (countEl) countEl.textContent = peers.length;
  }

  function _addActivityEntry(name, color, opCount, opType) {
    const ts = new Date().toLocaleTimeString();
    const typeLabel = opType === 'insert' ? 'insertó' : opType === 'delete' ? 'eliminó' : 'editó';
    const entry = { name, color, opCount, opType, ts };
    _activityLog.unshift(entry);
    if (_activityLog.length > 100) _activityLog.pop();

    const el = _panel?.querySelector('#collab-activity-log');
    if (!el) return;

    const empty = el.querySelector('.collab-muted');
    if (empty) empty.remove();

    const div = document.createElement('div');
    div.className = 'collab-activity-entry';
    div.innerHTML = `
      <span class="collab-activity-dot" style="background:${color}"></span>
      <span style="color:${color}"><b>${_escapeHTML(name)}</b></span>
      <span>${typeLabel} ${opCount} char${opCount !== 1 ? 's' : ''}</span>
      <span class="collab-activity-ts">${ts}</span>
    `;
    el.insertAdjacentElement('afterbegin', div);
    if (el.children.length > 50) el.lastChild?.remove();

    _incOpsSent(opCount);
  }

  function _renderChatMessage(msg, isOwn) {
    if (!_panel) return;
    const container = _panel.querySelector('#collab-chat-messages');
    if (!container) return;

    const empty = container.querySelector('.collab-chat-empty');
    if (empty) empty.remove();

    const local = isOwn || (msg.siteId === _localAwareness.siteId);
    const ts = new Date(msg.ts).toLocaleTimeString();

    const div = document.createElement('div');
    div.className = `collab-msg ${local ? 'collab-msg-own' : 'collab-msg-peer'}`;
    div.dataset.msgId = msg.id;

    let bioHtml = '';
    if (msg.bioAnnotation) {
      bioHtml = `<div class="collab-msg-bio">
        ${msg.bioAnnotation.icon} <em>${_escapeHTML(_bioLabelText(msg.bioAnnotation.label))}</em>
        ${msg.anchor ? `— Línea ${msg.anchor.line}` : ''}
      </div>`;
    }

    let anchorHtml = '';
    if (msg.anchor && !msg.bioAnnotation) {
      anchorHtml = `<a class="collab-msg-anchor" data-line="${msg.anchor.line}" href="#">L${msg.anchor.line}:${msg.anchor.col}</a>`;
    }

    div.innerHTML = `
      <div class="collab-msg-header">
        <span class="collab-msg-name" style="color:${msg.color}">${_escapeHTML(msg.name)}</span>
        ${anchorHtml}
        <span class="collab-msg-ts">${ts}</span>
      </div>
      ${bioHtml}
      <div class="collab-msg-text">${_escapeHTML(msg.text)}</div>
      <div class="collab-msg-reactions" data-msg-id="${msg.id}">
        <button class="collab-react-btn" data-emoji="👍" title="Me gusta">👍</button>
        <button class="collab-react-btn" data-emoji="🧬" title="Interesante biológicamente">🧬</button>
        <button class="collab-react-btn" data-emoji="❓" title="Pregunta">❓</button>
        <button class="collab-react-btn" data-emoji="✅" title="Aprobado">✅</button>
        <button class="collab-react-btn" data-emoji="⚠️" title="Cuidado">⚠️</button>
      </div>
    `;

    // Navigate to anchor line on click
    div.querySelector('.collab-msg-anchor')?.addEventListener('click', e => {
      e.preventDefault();
      const line = parseInt(e.target.dataset.line);
      const editor = window._synbioState?.editor;
      if (editor && line) editor.revealLineInCenter(line);
    });

    // Reaction buttons
    div.querySelector('.collab-msg-reactions')?.addEventListener('click', e => {
      const btn = e.target.closest('.collab-react-btn');
      if (btn) reactToMessage(msg.id, btn.dataset.emoji);
    });

    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
  }

  function _updateMessageReactions(messageId, reactions) {
    const el = _panel?.querySelector(`.collab-msg[data-msg-id="${messageId}"] .collab-msg-reactions`);
    if (!el) return;
    for (const btn of el.querySelectorAll('.collab-react-btn')) {
      const emoji = btn.dataset.emoji;
      const count = reactions[emoji]?.size || 0;
      btn.textContent = count > 0 ? `${emoji} ${count}` : emoji;
      btn.classList.toggle('collab-react-active', reactions[emoji]?.has(_localAwareness.siteId) || false);
    }
  }

  function _bioLabelText(label) {
    const m = {
      codon_change: 'Cambio de codón detectado',
      promoter_edit: 'Edición de promoter',
      gene_insert: 'Inserción de gen',
      primer_change: 'Modificación de primer',
      sequence_edit: 'Edición de secuencia',
      plasmid_edit: 'Modificación de plásmido',
      biosafety_edit: 'Edición de seguridad biológica',
    };
    return m[label] || label;
  }

  function _timeAgo(ts) {
    const secs = Math.floor((Date.now() - ts) / 1000);
    if (secs < 60) return `hace ${secs}s`;
    if (secs < 3600) return `hace ${Math.floor(secs / 60)}m`;
    return `hace ${Math.floor(secs / 3600)}h`;
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §9 — CSS
  // ═══════════════════════════════════════════════════════════════════════════

  function _injectCSS() {
    if (document.querySelector('#collab-engine-css')) return;
    const style = document.createElement('style');
    style.id = 'collab-engine-css';
    style.textContent = `
/* ── Collaborative Editing Panel ────────────────────────── */
.collab-panel {
  display: none;
  flex-direction: column;
  position: absolute;
  top: 0; right: 0;
  width: 380px;
  height: 100%;
  background: #0d1117;
  color: #c9d1d9;
  z-index: 1600;
  border-left: 1px solid #30363d;
  font-family: 'Inter', -apple-system, 'Segoe UI', sans-serif;
  font-size: 13px;
  box-shadow: -4px 0 24px rgba(0,0,0,.5);
}

.collab-header {
  display: flex;
  flex-direction: column;
  background: #161b22;
  border-bottom: 1px solid #30363d;
  flex-shrink: 0;
}

.collab-title {
  padding: 10px 12px 4px;
  font-weight: 700;
  font-size: 13px;
  color: #c77dff;
}

.collab-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px 6px;
}

.collab-status-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  margin-right: 4px;
}
.collab-status-online     { background:#1b3a2a; color:#3fb950; }
.collab-status-connecting { background:#2a2a1b; color:#d29922; }
.collab-status-broadcast  { background:#1b2a3a; color:#58a6ff; }
.collab-status-offline    { background:#21262d; color:#8b949e; }

.collab-tab-group { display: flex; gap: 1px; flex: 1; }
.collab-tab {
  flex: 1;
  padding: 4px 6px;
  background: transparent;
  color: #8b949e;
  border: none;
  cursor: pointer;
  font-size: 11px;
  font-weight: 500;
  border-radius: 4px;
  transition: all 0.15s;
}
.collab-tab:hover { color: #c9d1d9; background: #21262d; }
.collab-tab.active { color: #c77dff; background: #1a1326; }

.collab-close {
  background: transparent; border: none;
  color: #8b949e; font-size: 15px; cursor: pointer;
  padding: 3px 7px; border-radius: 4px;
}
.collab-close:hover { background: #da3633; color: #fff; }

.collab-body { flex: 1; overflow: hidden; }

.collab-tab-content { display: none; height: 100%; overflow-y: auto; }
.collab-tab-content.active { display: flex; flex-direction: column; }

.collab-main { flex: 1; padding: 10px; display: flex; flex-direction: column; gap: 10px; }

.collab-section-card {
  border: 1px solid #21262d;
  border-radius: 8px;
  overflow: hidden;
}
.collab-section-title {
  padding: 7px 10px;
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  color: #8b949e;
  background: #161b22;
  letter-spacing: 0.5px;
}
.collab-section-card > *:not(.collab-section-title) { padding: 8px 10px; }

.collab-identity-row { display: flex; gap: 12px; align-items: flex-start; padding: 10px; }

.collab-avatar {
  width: 40px; height: 40px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-weight: 800; font-size: 18px; color: #0d1117;
  flex-shrink: 0; border: 2px solid transparent;
}

.collab-identity-fields { flex: 1; display: flex; flex-direction: column; gap: 8px; }

.collab-field-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.collab-field-row label { font-size: 11px; color: #8b949e; min-width: 52px; }

.collab-input {
  flex: 1;
  padding: 4px 8px;
  background: #21262d;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 4px;
  font-size: 12px;
  min-width: 0;
}
.collab-input:focus { outline: none; border-color: #c77dff; }

.collab-colors { display: flex; gap: 4px; flex-wrap: wrap; }
.collab-color-swatch {
  width: 18px; height: 18px; border-radius: 50%;
  cursor: pointer; border: 2px solid transparent;
  transition: transform 0.15s;
}
.collab-color-swatch:hover { transform: scale(1.2); }
.collab-color-swatch.active { border-color: #fff; transform: scale(1.15); }

.collab-mono { font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #8b949e; }

.collab-conn-btns { display: flex; gap: 6px; padding: 8px 10px; flex-wrap: wrap; }
.collab-conn-info { padding: 6px 10px; }

.collab-btn {
  padding: 5px 12px;
  border: 1px solid #30363d;
  border-radius: 6px;
  background: #21262d;
  color: #c9d1d9;
  cursor: pointer;
  font-size: 12px;
  transition: all 0.15s;
  white-space: nowrap;
}
.collab-btn:hover:not(:disabled) { background: #30363d; }
.collab-btn:disabled { opacity: 0.4; cursor: default; }
.collab-btn-primary { background: #6e40c9; border-color: #7c4fe0; color: #fff; }
.collab-btn-primary:hover:not(:disabled) { background: #7c4fe0; }
.collab-btn-sm { padding: 3px 9px; font-size: 11px; }

.collab-kv { display: flex; justify-content: space-between; padding: 3px 0; font-size: 12px; }
.collab-kv span:first-child { color: #8b949e; }
.collab-kv span:last-child  { color: #c9d1d9; font-weight: 500; }

.collab-muted { color: #484f58; font-style: italic; font-size: 12px; margin: 6px 0; }
.collab-hint  { font-size: 12px; color: #8b949e; line-height: 1.6; }

.collab-instructions { padding: 8px 10px; font-size: 12px; color: #8b949e; line-height: 1.7; }
.collab-instructions p { margin: 4px 0; }
.collab-instructions b { color: #c9d1d9; }
.collab-instructions code { font-family: monospace; background: #21262d; padding: 1px 5px; border-radius: 3px; }

/* ── Peer list ── */
.collab-peer-list { padding: 8px 10px; display: flex; flex-direction: column; gap: 8px; }
.collab-peer-card { display: flex; gap: 10px; align-items: flex-start; padding: 6px; border-radius: 6px; background: #161b22; }
.collab-peer-avatar {
  width: 32px; height: 32px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 14px; color: #0d1117;
  flex-shrink: 0; border: 2px solid transparent;
}
.collab-peer-info { flex: 1; }
.collab-peer-name { font-weight: 600; font-size: 13px; }
.collab-peer-detail { font-size: 11px; color: #8b949e; }
.collab-peer-ago { font-size: 11px; color: #484f58; }

.collab-cursor-legend {
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px 10px;
}
.collab-legend-item { display: flex; align-items: center; gap: 8px; }
.collab-legend-bar { width: 3px; height: 16px; border-left: 3px solid; }

/* ── Activity log ── */
.collab-activity-toolbar { display: flex; padding: 8px; border-bottom: 1px solid #21262d; }
.collab-activity-log { padding: 8px; display: flex; flex-direction: column; gap: 4px; }
.collab-activity-entry {
  display: flex; align-items: center; gap: 6px;
  font-size: 12px; padding: 4px 0;
  border-bottom: 1px solid #21262d11;
}
.collab-activity-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.collab-activity-ts  { margin-left: auto; color: #484f58; font-size: 11px; }

/* ── Chat ── */
.collab-chat-container {
  display: flex; flex-direction: column; height: 100%; overflow: hidden;
}
.collab-chat-messages {
  flex: 1; overflow-y: auto; padding: 10px 10px 6px;
  display: flex; flex-direction: column; gap: 8px;
}
.collab-chat-input-area {
  border-top: 1px solid #21262d;
  padding: 8px;
  flex-shrink: 0;
  background: #0d1117;
}
.collab-chat-row { display: flex; gap: 6px; align-items: flex-end; }
.collab-chat-textarea {
  flex: 1;
  resize: none;
  background: #161b22;
  color: #c9d1d9;
  border: 1px solid #30363d;
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 12px;
  font-family: inherit;
  line-height: 1.5;
}
.collab-chat-textarea:focus { outline: none; border-color: #c77dff; }
.collab-chat-send {
  padding: 7px 14px;
  font-size: 14px;
  border-radius: 6px;
  align-self: flex-end;
}

.collab-chat-hints {
  display: flex; flex-wrap: wrap; gap: 4px;
  margin-top: 6px;
}
.collab-hint-btn {
  padding: 2px 8px;
  background: #1a1326;
  border: 1px solid #3d2566;
  border-radius: 999px;
  color: #c77dff;
  font-size: 10px;
  cursor: pointer;
  transition: all 0.15s;
}
.collab-hint-btn:hover { background: #2a1a40; }

.collab-chat-context {
  font-size: 10px; color: #8b949e; padding: 2px 0 4px;
  font-style: italic;
}

/* ── Individual messages ── */
.collab-msg { display: flex; flex-direction: column; max-width: 96%; }
.collab-msg-own { align-self: flex-end; align-items: flex-end; }
.collab-msg-peer { align-self: flex-start; align-items: flex-start; }

.collab-msg-header {
  display: flex; align-items: center; gap: 6px;
  font-size: 11px; margin-bottom: 2px;
}
.collab-msg-name { font-weight: 700; }
.collab-msg-ts   { color: #484f58; margin-left: auto; }
.collab-msg-anchor { font-size: 10px; color: #58a6ff; text-decoration: none; }
.collab-msg-anchor:hover { text-decoration: underline; }

.collab-msg-bio {
  font-size: 11px; color: #d29922;
  background: #2a1f00; border-radius: 4px; padding: 2px 8px;
  margin-bottom: 3px; border-left: 2px solid #d29922;
}

.collab-msg-text {
  background: #161b22;
  padding: 7px 10px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  max-width: 100%;
}
.collab-msg-own .collab-msg-text {
  background: #1a1326;
  border: 1px solid #3d2566;
}

.collab-msg-reactions {
  display: flex; gap: 4px; margin-top: 4px;
}
.collab-react-btn {
  background: transparent; border: 1px solid #21262d;
  border-radius: 999px; padding: 1px 6px;
  font-size: 11px; cursor: pointer; color: #8b949e;
  transition: all 0.15s;
}
.collab-react-btn:hover { background: #21262d; }
.collab-react-active { background: #1a1326 !important; border-color: #c77dff !important; color: #c77dff !important; }

/* ── Remote cursor (Monaco IContentWidget) ── */
.collab-cursor-widget {
  display: flex;
  align-items: flex-start;
  height: 0;
  pointer-events: none;
  position: relative;
}
.collab-cursor-bar {
  width: 2px;
  height: 18px;
  border-left: 2px solid;
  border-left-color: inherit;
  animation: collab-blink 1s step-end infinite;
  margin-right: 0;
}
.collab-cursor-label {
  font-size: 10px;
  font-weight: 700;
  color: #0d1117;
  padding: 0px 4px;
  border-radius: 0 3px 3px 3px;
  white-space: nowrap;
  position: absolute;
  top: -15px;
  left: 2px;
  line-height: 14px;
  pointer-events: none;
}
@keyframes collab-blink {
  0%, 100% { opacity: 1; }
  50%       { opacity: 0; }
}

/* ── Toast notification ── */
.collab-toast {
  position: fixed;
  bottom: 20px;
  right: 20px;
  max-width: 300px;
  background: #161b22;
  border: 1px solid #30363d;
  border-left: 3px solid transparent;
  border-radius: 8px;
  padding: 10px 14px;
  font-size: 12px;
  z-index: 9999;
  opacity: 0;
  transform: translateY(10px);
  transition: all 0.35s ease;
  box-shadow: 0 4px 16px rgba(0,0,0,0.5);
}
.collab-toast-show { opacity: 1; transform: translateY(0); }

/* ── Scrollbars ── */
.collab-panel ::-webkit-scrollbar { width: 5px; }
.collab-panel ::-webkit-scrollbar-track { background: #0d1117; }
.collab-panel ::-webkit-scrollbar-thumb { background: #30363d; border-radius: 3px; }
.collab-panel ::-webkit-scrollbar-thumb:hover { background: #484f58; }
`;
    document.head.appendChild(style);
  }


  // ═══════════════════════════════════════════════════════════════════════════
  // §10 — PUBLIC API
  // ═══════════════════════════════════════════════════════════════════════════

  function _log(msg) { console.log(`[Collaborative] ${msg}`); }

  function show() {
    if (!_initialized) {
      _initPanel();
    }
    initSession().catch(error => _log(`Session initialization failed: ${error.message}`));
    if (_panel) _panel.style.display = 'flex';
    // Auto-attach to editor when shown
    const editor = window._synbioState?.editor;
    if (editor && !_changeDisposable) attachToEditor(editor);
  }
  function hide()      { if (_panel) _panel.style.display = 'none'; }
  function isVisible() { return _panel && _panel.style.display !== 'none'; }
  function toggle()    { isVisible() ? hide() : show(); }

  // Initialize session immediately (silent, before any UI)
  initSession().catch(() => {});

  return {
    // Panel
    show, hide, isVisible, toggle,

    // Session
    initSession,
    setUserName,
    setUserColor,
    connect,
    disconnect,

    // Editor integration
    attachToEditor,

    // CRDT (low-level, exposed for testing / advanced use)
    createDoc,
    rgaInsert,
    rgaDelete,
    rgaToString,
    genInserts,
    genDeletes,

    // Chat
    sendChatMessage,
    reactToMessage,

    // Awareness
    updateAwareness,

    // Data access
    get doc()           { return _doc; },
    get sessionState()  { return _sessionState; },
    get transport()     { return _transport; },
    get peers()         { return [..._peerAwareness.values()]; },
    get localUser()     { return { ..._localAwareness }; },
    get chatMessages()  { return [..._chatMessages]; },
    get causalBuffer()  { return _causalBuffer.length; },
  };
})();
