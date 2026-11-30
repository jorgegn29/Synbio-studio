const fs = require('fs');
const path = require('path');

const MAX_CHAT_MESSAGES = 200;

function createDefaultState() {
    return {
        session: {
            siteId: null,
            name: null,
            color: null,
            lastRoomId: 'default',
            lastWsUrl: 'ws://localhost:3001',
            updatedAt: null,
        },
        rooms: {},
    };
}

function normalizeRoomId(roomId) {
    return typeof roomId === 'string' && roomId.trim() ? roomId.trim() : 'default';
}

function sanitizeMessage(message) {
    if (!message || typeof message !== 'object') return null;
    return {
        id: typeof message.id === 'string' ? message.id : `message-${Date.now()}`,
        siteId: typeof message.siteId === 'string' ? message.siteId : null,
        name: typeof message.name === 'string' ? message.name : 'Unknown',
        color: typeof message.color === 'string' ? message.color : '#58a6ff',
        text: typeof message.text === 'string' ? message.text : '',
        ts: Number.isFinite(message.ts) ? Number(message.ts) : Date.now(),
        anchor: message.anchor && typeof message.anchor === 'object'
            ? {
                line: Number.isFinite(message.anchor.line) ? Number(message.anchor.line) : null,
                col: Number.isFinite(message.anchor.col) ? Number(message.anchor.col) : null,
            }
            : null,
        bioAnnotation: message.bioAnnotation && typeof message.bioAnnotation === 'object'
            ? {
                label: typeof message.bioAnnotation.label === 'string' ? message.bioAnnotation.label : null,
                icon: typeof message.bioAnnotation.icon === 'string' ? message.bioAnnotation.icon : null,
                line: Number.isFinite(message.bioAnnotation.line) ? Number(message.bioAnnotation.line) : null,
            }
            : null,
        replyTo: typeof message.replyTo === 'string' ? message.replyTo : null,
        reactions: Object.fromEntries(
            Object.entries(message.reactions || {}).map(([emoji, siteIds]) => {
                const normalizedSiteIds = Array.isArray(siteIds)
                    ? siteIds.filter((siteId) => typeof siteId === 'string')
                    : [];
                return [emoji, normalizedSiteIds];
            })
        ),
    };
}

function sanitizeRoomState(roomId, roomState = {}) {
    const normalizedRoomId = normalizeRoomId(roomId);
    const chat = Array.isArray(roomState.chat)
        ? roomState.chat.map(sanitizeMessage).filter(Boolean).slice(-MAX_CHAT_MESSAGES)
        : [];

    return {
        roomId: normalizedRoomId,
        wsUrl: typeof roomState.wsUrl === 'string' && roomState.wsUrl.trim()
            ? roomState.wsUrl.trim()
            : 'ws://localhost:3001',
        transport: typeof roomState.transport === 'string' ? roomState.transport : 'offline',
        lastConnectedAt: Number.isFinite(roomState.lastConnectedAt) ? Number(roomState.lastConnectedAt) : null,
        updatedAt: Date.now(),
        chat,
    };
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function createCollaborationSessionStore({ userDataPath, secretsManager = null }) {
    const storePath    = path.join(userDataPath, 'synbio-collaboration-store.json');
    const storeEncPath = path.join(userDataPath, 'synbio-collaboration-store.json.enc');
    let state = createDefaultState();

    function encryptionActive() {
        try { return Boolean(secretsManager && secretsManager.isReady() && !secretsManager.isLocked()); }
        catch (_) { return false; }
    }

    function loadState() {
        // Prefer the encrypted store if present.
        if (fs.existsSync(storeEncPath) && secretsManager) {
            try {
                const buf = fs.readFileSync(storeEncPath);
                const parsed = secretsManager.decryptJson(buf, { audit: 'collaboration:open' });
                state = {
                    session: { ...createDefaultState().session, ...(parsed?.session || {}) },
                    rooms: {},
                };
                for (const [roomId, roomState] of Object.entries(parsed?.rooms || {})) {
                    const sanitized = sanitizeRoomState(roomId, roomState);
                    state.rooms[sanitized.roomId] = sanitized;
                }
                return;
            } catch (error) {
                console.warn('[CollaborationStore] Failed to decrypt persisted state:', error.message);
                state = createDefaultState();
                return;
            }
        }
        if (!fs.existsSync(storePath)) {
            state = createDefaultState();
            return;
        }

        try {
            const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8'));
            state = {
                session: {
                    ...createDefaultState().session,
                    ...(parsed?.session || {}),
                },
                rooms: {},
            };

            for (const [roomId, roomState] of Object.entries(parsed?.rooms || {})) {
                const sanitized = sanitizeRoomState(roomId, roomState);
                state.rooms[sanitized.roomId] = sanitized;
            }
        } catch (error) {
            console.warn('[CollaborationStore] Failed to load persisted state, using defaults:', error.message);
            state = createDefaultState();
        }
    }

    function persistState() {
        fs.mkdirSync(path.dirname(storePath), { recursive: true });
        if (encryptionActive()) {
            const envelope = secretsManager.encryptJson(state, { audit: 'collaboration:write' });
            const tmp = `${storeEncPath}.tmp-${process.pid}`;
            fs.writeFileSync(tmp, envelope, { mode: 0o600 });
            try { fs.chmodSync(tmp, 0o600); } catch (_) {}
            fs.renameSync(tmp, storeEncPath);
            if (fs.existsSync(storePath)) {
                try { fs.unlinkSync(storePath); } catch (_) {}
            }
        } else {
            fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8');
        }
    }

    function getSession() {
        return clone(state.session);
    }

    function saveSession(sessionPatch = {}) {
        state.session = {
            ...state.session,
            ...(sessionPatch || {}),
            lastRoomId: normalizeRoomId(sessionPatch.lastRoomId || state.session.lastRoomId),
            lastWsUrl: typeof (sessionPatch.lastWsUrl || state.session.lastWsUrl) === 'string'
                ? (sessionPatch.lastWsUrl || state.session.lastWsUrl).trim() || 'ws://localhost:3001'
                : 'ws://localhost:3001',
            updatedAt: Date.now(),
        };
        persistState();
        return getSession();
    }

    function getRoomState(roomId) {
        const normalizedRoomId = normalizeRoomId(roomId);
        const roomState = state.rooms[normalizedRoomId] || sanitizeRoomState(normalizedRoomId, {});
        return clone(roomState);
    }

    function saveRoomState(roomId, roomStatePatch = {}) {
        const normalizedRoomId = normalizeRoomId(roomId);
        const current = state.rooms[normalizedRoomId] || sanitizeRoomState(normalizedRoomId, {});
        const nextState = sanitizeRoomState(normalizedRoomId, {
            ...current,
            ...(roomStatePatch || {}),
        });
        state.rooms[normalizedRoomId] = nextState;
        persistState();
        return clone(nextState);
    }

    loadState();

    return {
        getSession,
        saveSession,
        getRoomState,
        saveRoomState,
        close() {},
    };
}

module.exports = {
    createCollaborationSessionStore,
};