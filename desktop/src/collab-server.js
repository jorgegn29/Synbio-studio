#!/usr/bin/env node
/**
 * SynBio Studio — Collaborative Editing WebSocket Server
 * collab-server.js
 *
 * Lightweight room-based op-relay server for the CRDT collaborative engine.
 * Uses Node.js built-in 'http' + the 'ws' package (bundled with Electron).
 *
 * Protocol (newline-delimited JSON over WebSocket):
 *
 *   Client → Server:
 *     { type:'join',         siteId, name, roomId }
 *     { type:'op',           siteId, roomId, vc, ops }
 *     { type:'awareness',    siteId, roomId, state }
 *     { type:'chat',         siteId, roomId, ...chatMsg }
 *     { type:'sync-request', siteId, roomId }
 *
 *   Server → Client:
 *     { type:'peer-list',   peers: [...awarenessStates] }
 *     { type:'sync-state',  targetSiteId, serializedDoc }
 *     { type:'op',          siteId, vc, ops }  ← relayed to others in room
 *     { type:'awareness',   state }             ← relayed
 *     { type:'chat',        ...chatMsg }         ← relayed
 *
 * Usage:
 *   node collab-server.js [--port 3001] [--host 127.0.0.1]
 *
 * Security:
 *   - Binds to 127.0.0.1 (localhost) only by default
 *   - No authentication (intended for trusted LAN / same-machine use)
 *   - Input messages are size-limited to 512 KB to prevent memory abuse
 *   - Maximum 50 clients per room
 *   - No external network access required
 */

'use strict';

const http     = require('http');
const WebSocket = require('ws');
const crypto    = require('crypto');

// ── Configuration ────────────────────────────────────────────────────────────
let PORT = 3001;
let HOST = '127.0.0.1';

for (let i = 2; i < process.argv.length; i++) {
  if (process.argv[i] === '--port' && process.argv[i + 1]) PORT = parseInt(process.argv[++i]);
  if (process.argv[i] === '--host' && process.argv[i + 1]) HOST = process.argv[++i];
}

const MAX_MESSAGE_BYTES     = 512 * 1024;   // 512 KB per message
const MAX_CLIENTS_PER_ROOM  = 50;
const PING_INTERVAL_MS      = 20000;
const CLIENT_TIMEOUT_MS     = 60000;
const OP_BUFFER_PER_ROOM    = 2000;         // last N ops kept for late joiners
const ROOM_IDLE_TIMEOUT_MS  = 3600 * 1000; // 1 hour

// ── Room state ───────────────────────────────────────────────────────────────
// rooms: Map<roomId, {
//   clients:   Set<ClientState>,
//   opLog:     Object[],          ← bounded ring buffer of all ops ever sent
//   docState:  Object|null,       ← latest full doc snapshot (from sync-state)
//   awareness: Map<siteId, Object>,
//   chat:      Object[],
//   createdAt: number,
//   lastActive: number,
// }>

const rooms = new Map();

function getOrCreateRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      clients:    new Set(),
      opLog:      [],
      docState:   null,
      awareness:  new Map(),
      chat:       [],
      createdAt:  Date.now(),
      lastActive: Date.now(),
    });
    log(`Room created: "${roomId}"`);
  }
  return rooms.get(roomId);
}

function cleanupRoom(roomId) {
  const room = rooms.get(roomId);
  if (!room) return;
  if (room.clients.size === 0 && Date.now() - room.lastActive > ROOM_IDLE_TIMEOUT_MS) {
    rooms.delete(roomId);
    log(`Room removed (idle): "${roomId}"`);
  }
}

// ── HTTP server ───────────────────────────────────────────────────────────────
const httpServer = http.createServer((req, res) => {
  if (req.url === '/health') {
    const stats = {
      status:  'ok',
      rooms:   rooms.size,
      clients: [...rooms.values()].reduce((n, r) => n + r.clients.size, 0),
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(stats));
    return;
  }
  res.writeHead(404);
  res.end('SynBio Collab Server');
});

// ── WebSocket server ──────────────────────────────────────────────────────────
const wss = new WebSocket.Server({ server: httpServer, maxPayload: MAX_MESSAGE_BYTES });

wss.on('connection', (ws, req) => {
  const remoteIp = req.socket.remoteAddress;
  log(`Client connected from ${remoteIp}`);

  // Per-client state
  const client = {
    ws,
    siteId:   null,
    name:     'Unknown',
    roomId:   null,
    alive:    true,
    joinedAt: Date.now(),
  };

  // ── Heartbeat ──
  const pingTimer = setInterval(() => {
    if (!client.alive) {
      clearInterval(pingTimer);
      ws.terminate();
      log(`Client terminated (no pong): ${client.siteId?.substring(0, 8)}`);
      return;
    }
    client.alive = false;
    ws.ping();
  }, PING_INTERVAL_MS);

  ws.on('pong', () => { client.alive = true; });

  // ── Message handler ──
  ws.on('message', rawData => {
    // Input validation: size already enforced by maxPayload option
    let msg;
    try {
      msg = JSON.parse(rawData.toString('utf8'));
    } catch {
      sendTo(ws, { type: 'error', message: 'Invalid JSON' });
      return;
    }

    // Sanitize siteId — allow only alphanumeric and hyphen, max 64 chars
    if (msg.siteId && typeof msg.siteId === 'string') {
      msg.siteId = msg.siteId.replace(/[^a-zA-Z0-9\-_]/g, '').substring(0, 64);
    }
    // Sanitize roomId
    if (msg.roomId && typeof msg.roomId === 'string') {
      msg.roomId = msg.roomId.replace(/[^a-zA-Z0-9\-_]/g, '').substring(0, 64);
    }

    switch (msg.type) {
      case 'join':      handleJoin(client, msg);     break;
      case 'op':        handleOp(client, msg);        break;
      case 'awareness': handleAwareness(client, msg); break;
      case 'chat':      handleChat(client, msg);      break;
      case 'sync-request': handleSyncRequest(client, msg); break;
      case 'sync-state':   handleSyncState(client, msg);   break;
      default:
        // Unknown message type — silently ignore (forward compatibility)
        break;
    }
  });

  // ── Disconnect ──
  ws.on('close', () => {
    clearInterval(pingTimer);
    if (client.roomId) {
      const room = rooms.get(client.roomId);
      if (room) {
        room.clients.delete(client);
        if (client.siteId) room.awareness.delete(client.siteId);

        // Notify peers
        broadcastToRoom(client.roomId, {
          type: 'awareness',
          state: { siteId: client.siteId, name: client.name, online: false },
        }, client);

        log(`Client left room "${client.roomId}": ${client.name} (${client.siteId?.substring(0, 8)})`);
        cleanupRoom(client.roomId);
      }
    }
    log(`Client disconnected: ${remoteIp}`);
  });

  ws.on('error', err => {
    log(`Client error (${remoteIp}): ${err.message}`);
  });
});

// ── Message handlers ──────────────────────────────────────────────────────────

function handleJoin(client, msg) {
  const { siteId, name, roomId } = msg;
  if (!siteId || !roomId) {
    sendTo(client.ws, { type: 'error', message: 'join requires siteId and roomId' });
    return;
  }

  const room = getOrCreateRoom(roomId);

  // Limit clients per room
  if (room.clients.size >= MAX_CLIENTS_PER_ROOM) {
    sendTo(client.ws, { type: 'error', message: `Room "${roomId}" is full (max ${MAX_CLIENTS_PER_ROOM})` });
    return;
  }

  // Remove any stale client with same siteId (reconnect)
  for (const c of room.clients) {
    if (c.siteId === siteId && c !== client) {
      c.ws.terminate();
      room.clients.delete(c);
      break;
    }
  }

  // Update client state
  client.siteId = siteId;
  client.name   = (typeof name === 'string' ? name : 'Unknown').substring(0, 64);
  client.roomId = roomId;
  room.clients.add(client);
  room.lastActive = Date.now();

  log(`Client joined room "${roomId}": ${client.name} (${siteId.substring(0, 8)})`);

  // Send peer list to newcomer
  const peers = [...room.awareness.values()].map(a => ({ ...a }));
  sendTo(client.ws, { type: 'peer-list', peers });

  // Notify existing peers of new joiner
  broadcastToRoom(roomId, {
    type: 'awareness',
    state: { siteId, name: client.name, online: true },
  }, client);

  // Send latest doc snapshot if available
  if (room.docState) {
    sendTo(client.ws, {
      type: 'sync-state',
      targetSiteId: siteId,
      serializedDoc: room.docState,
    });
  } else if (room.opLog.length > 0) {
    // No snapshot: send buffered ops so newcomer can reconstruct
    sendTo(client.ws, {
      type: 'op-replay',
      ops: room.opLog,
    });
  }
}

function handleOp(client, msg) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;

  room.lastActive = Date.now();

  // Validate ops array
  if (!Array.isArray(msg.ops) || msg.ops.length === 0) return;
  if (msg.ops.length > 10000) {
    sendTo(client.ws, { type: 'error', message: 'Op batch too large (max 10000)' });
    return;
  }

  // Store in op log (ring buffer)
  const record = {
    type:   'op',
    siteId: client.siteId,
    vc:     msg.vc || {},
    ops:    msg.ops,
    ts:     Date.now(),
  };
  room.opLog.push(record);
  if (room.opLog.length > OP_BUFFER_PER_ROOM) room.opLog.shift();

  // Relay to all other clients in room
  broadcastToRoom(client.roomId, record, client);
}

function handleAwareness(client, msg) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;

  if (msg.state && client.siteId) {
    room.awareness.set(client.siteId, { ...msg.state, siteId: client.siteId });
  }
  room.lastActive = Date.now();

  broadcastToRoom(client.roomId, { type: 'awareness', state: msg.state }, client);
}

function handleChat(client, msg) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;

  // Validate and sanitize chat message
  if (typeof msg.text !== 'string' || msg.text.length === 0) return;
  msg.text = msg.text.substring(0, 2000);

  const chatMsg = {
    type:   'chat',
    id:     msg.id || crypto.randomUUID(),
    siteId: client.siteId,
    name:   client.name,
    color:  (typeof msg.color === 'string' && /^#[0-9a-f]{6}$/i.test(msg.color)) ? msg.color : '#c77dff',
    text:   msg.text,
    ts:     Date.now(),
    anchor: msg.anchor || null,
    bioAnnotation: msg.bioAnnotation || null,
    replyTo: msg.replyTo || null,
  };

  room.chat.push(chatMsg);
  if (room.chat.length > 500) room.chat.shift();
  room.lastActive = Date.now();

  broadcastToRoom(client.roomId, chatMsg, client);
}

function handleSyncRequest(client, msg) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;

  // Forward sync-request to all other clients in room
  // (another peer will respond with sync-state)
  broadcastToRoom(client.roomId, {
    type:   'sync-request',
    siteId: client.siteId,
  }, client);
}

function handleSyncState(client, msg) {
  if (!client.roomId) return;
  const room = rooms.get(client.roomId);
  if (!room) return;

  // Store the latest doc snapshot
  if (msg.serializedDoc) {
    room.docState = msg.serializedDoc;
  }

  // If targeted at a specific client, relay to them
  if (msg.targetSiteId) {
    for (const c of room.clients) {
      if (c.siteId === msg.targetSiteId) {
        sendTo(c.ws, { type: 'sync-state', targetSiteId: msg.targetSiteId, serializedDoc: msg.serializedDoc });
        break;
      }
    }
  }
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function sendTo(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(msg));
    } catch (e) {
      log(`Send error: ${e.message}`);
    }
  }
}

function broadcastToRoom(roomId, msg, excludeClient) {
  const room = rooms.get(roomId);
  if (!room) return;
  const serialized = JSON.stringify(msg);
  for (const c of room.clients) {
    if (c !== excludeClient && c.ws.readyState === WebSocket.OPEN) {
      try { c.ws.send(serialized); } catch {}
    }
  }
}

function log(msg) {
  const ts = new Date().toISOString().replace('T', ' ').substring(0, 19);
  console.log(`[${ts}] ${msg}`);
}

// ── Periodic cleanup ──────────────────────────────────────────────────────────
setInterval(() => {
  for (const [roomId, room] of rooms.entries()) {
    if (room.clients.size === 0) cleanupRoom(roomId);
  }
}, 60000);

// ── Stats logging ─────────────────────────────────────────────────────────────
setInterval(() => {
  const totalClients = [...rooms.values()].reduce((n, r) => n + r.clients.size, 0);
  if (totalClients > 0 || rooms.size > 0) {
    log(`Stats — rooms: ${rooms.size}, clients: ${totalClients}`);
  }
}, 30000);

// ── Start ─────────────────────────────────────────────────────────────────────
httpServer.listen(PORT, HOST, () => {
  log(`SynBio Collab Server listening on ws://${HOST}:${PORT}`);
  log(`Health check: http://${HOST}:${PORT}/health`);
  log('Ready to relay CRDT ops between SynBio Studio peers.');
});

// ── Graceful shutdown ─────────────────────────────────────────────────────────
function shutdown() {
  log('Shutting down…');
  wss.clients.forEach(ws => ws.close());
  httpServer.close(() => { log('Server closed.'); process.exit(0); });
}
process.on('SIGINT',  shutdown);
process.on('SIGTERM', shutdown);
