// ============================================================================
// SynBio Studio — Secrets Manager  (data-at-rest + keychain + rotation)
//
// Responsibilities
// ────────────────
//   • Bootstraps a Data Encryption Key (DEK) hierarchy:
//
//        OS Keychain  ─┐
//                      ├──►  Key-Encryption-Key (KEK)  ──► wraps active DEK(s)
//        Passphrase  ──┘                                    AES-256-GCM envelope
//
//     - On macOS the KEK ride on Keychain via Electron `safeStorage` (Keychain).
//     - On Windows it rides DPAPI (per-user, machine-bound).
//     - On Linux it rides libsecret/kwallet via Electron `safeStorage`.
//     - If the OS keychain backend is not available (e.g. headless CI, sandboxed
//       Linux without libsecret), we fall back to a passphrase-derived KEK
//       (PBKDF2-SHA256, 250 000 iterations, random per-install salt).
//     - The user MAY ALSO add a passphrase on top of the keychain. In that case
//       the KEK is double-wrapped (passphrase first, then safeStorage), so a
//       cloned profile is unusable without the passphrase even if the OS
//       keychain is unlocked.
//
//   • Provides AES-256-GCM envelope encryption with a versioned, key-rotatable
//     header:  [magic 4][version 1][keyId 16][iv 12][tag 16][ciphertext …]
//     Old envelopes remain readable after key rotation because the keyId
//     identifies which DEK to use.
//
//   • Append-only access audit log written to userData/.secrets/audit.log
//     (JSON Lines).  Every encrypt/decrypt of "sensitive" data, every
//     unlock/lock, every rotation and every passphrase change is logged.
//
//   • Sensitive-data access control:  callers may guard operations with
//     `withSensitiveAccess(reason, fn)`.  If the user has marked the vault as
//     "passphrase-required-for-sensitive", the function will throw unless
//     the vault is currently unlocked (the unlock window expires after
//     `sensitiveSessionMs`).
//
//   • Key rotation:  `rotateKey({ reason })` generates a new active DEK,
//     rewraps it under the current KEK, archives the previous DEKs (kept for
//     decryption only).  Stores using the manager can then re-encrypt their
//     payload with the new active key on the next write.
//
// File layout under userData/.secrets/
// ────────────────────────────────────
//   master.json          metadata (active key id, list of wrapped keys, kdf,
//                        rotation history, passphrase status, settings)
//   audit.log            JSONL append-only audit trail
//
// Threat model
// ────────────
//   In-scope:    laptop theft, file copy from disk, accidental backup leak.
//   Out-of-scope: live malware on the user account that can ask Electron to
//                 decrypt for it (this is a fundamental limit of any user-
//                 mode crypto and applies to BitLocker, FileVault, 1Password,
//                 etc. equally).  We mitigate by gating sensitive ops behind
//                 a passphrase that is never persisted.
// ============================================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { safeStorage } = require('electron');

const MAGIC      = Buffer.from('SBSC', 'ascii');   // SynBio Studio Cipher
const VERSION    = 1;
const KEY_ID_LEN = 16;                             // 128-bit key id
const IV_LEN     = 12;                             // GCM recommended
const TAG_LEN    = 16;
const HEADER_LEN = MAGIC.length + 1 + KEY_ID_LEN + IV_LEN + TAG_LEN;
const PBKDF2_ITERATIONS = 250_000;
const PBKDF2_SALT_LEN   = 16;
const SENSITIVE_DEFAULT_MS = 5 * 60 * 1000;        // 5 minutes

// ── Helpers ─────────────────────────────────────────────────────────────────

function now() { return new Date().toISOString(); }

function safeMkdir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    // Best-effort restrict on POSIX. Windows ignores chmod but DPAPI handles ACLs.
    try { fs.chmodSync(dir, 0o700); } catch (_) {}
}

function readJsonSafe(filePath) {
    if (!fs.existsSync(filePath)) return null;
    try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); }
    catch (_) { return null; }
}

function writeJsonAtomic(filePath, data) {
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    try { fs.chmodSync(tmp, 0o600); } catch (_) {}
    fs.renameSync(tmp, filePath);
}

function constantTimeEq(a, b) {
    if (!Buffer.isBuffer(a) || !Buffer.isBuffer(b)) return false;
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

// ── Manager factory ─────────────────────────────────────────────────────────

function createSecretsManager({ userDataPath, sensitiveSessionMs = SENSITIVE_DEFAULT_MS } = {}) {
    if (!userDataPath) throw new Error('SecretsManager requires userDataPath');

    const baseDir   = path.join(userDataPath, '.secrets');
    const masterPath = path.join(baseDir, 'master.json');
    const auditPath  = path.join(baseDir, 'audit.log');
    safeMkdir(baseDir);

    // In-memory state (never persisted in plaintext)
    /** @type {Map<string, Buffer>} keyId → 32-byte DEK */
    const dekCache = new Map();
    /** @type {Buffer|null} 32-byte KEK derived from passphrase, when set */
    let passphraseKek = null;
    /** @type {number} epoch ms until which sensitive-data access is unlocked */
    let sensitiveUnlockUntil = 0;

    // Detect keychain backend
    const keychainAvailable = (() => {
        try {
            return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function'
                && safeStorage.isEncryptionAvailable());
        } catch (_) { return false; }
    })();
    const keychainBackend = (() => {
        try {
            if (process.platform === 'darwin') return 'keychain';
            if (process.platform === 'win32')  return 'dpapi';
            if (typeof safeStorage.getSelectedStorageBackend === 'function') {
                return safeStorage.getSelectedStorageBackend();
            }
            return 'unknown';
        } catch (_) { return 'unknown'; }
    })();

    // ── Audit log (best-effort, fail-open so storage operations never break) ─
    function audit(event, details = {}) {
        try {
            const entry = JSON.stringify({
                ts: now(),
                event,
                pid: process.pid,
                ...details,
            }) + '\n';
            fs.appendFileSync(auditPath, entry, { mode: 0o600 });
            try { fs.chmodSync(auditPath, 0o600); } catch (_) {}
        } catch (_) { /* swallow */ }
    }

    function readAudit({ limit = 200 } = {}) {
        if (!fs.existsSync(auditPath)) return [];
        const text = fs.readFileSync(auditPath, 'utf8');
        const lines = text.split(/\r?\n/).filter(Boolean);
        const tail = lines.slice(-Math.max(1, Math.min(limit, 2000)));
        return tail.map((line) => {
            try { return JSON.parse(line); } catch (_) { return { raw: line }; }
        });
    }

    // ── KEK derivation ──────────────────────────────────────────────────────
    function deriveKekFromPassphrase(passphrase, saltB64) {
        const salt = Buffer.from(saltB64, 'base64');
        return crypto.pbkdf2Sync(
            String(passphrase || ''), salt, PBKDF2_ITERATIONS, 32, 'sha256'
        );
    }

    function wrapDek(dek, master) {
        // Wrap a DEK with the available KEKs (keychain and/or passphrase)
        const wrapped = {};
        // Layer 1: passphrase wrap (if a passphrase is set)
        let payload = dek;
        if (master.passphrase?.enabled) {
            if (!passphraseKek) {
                throw new Error('Vault locked: passphrase required to wrap a new key.');
            }
            const iv = crypto.randomBytes(IV_LEN);
            const cipher = crypto.createCipheriv('aes-256-gcm', passphraseKek, iv);
            const ct = Buffer.concat([cipher.update(payload), cipher.final()]);
            const tag = cipher.getAuthTag();
            wrapped.passphrase = { iv: iv.toString('base64'), tag: tag.toString('base64'), ct: ct.toString('base64') };
            payload = Buffer.concat([iv, tag, ct]); // for the next layer
        }
        // Layer 2: keychain wrap (if available)
        if (keychainAvailable) {
            const enc = safeStorage.encryptString(payload.toString('base64'));
            wrapped.keychain = enc.toString('base64');
        } else if (!master.passphrase?.enabled) {
            throw new Error('No KEK source available: enable a passphrase or run on a system with OS keychain support.');
        }
        return wrapped;
    }

    function unwrapDek(wrapped, master) {
        let payload;
        // Reverse of wrap: keychain layer first
        if (wrapped.keychain) {
            if (!keychainAvailable) {
                throw new Error('This vault was wrapped by the OS keychain, but no keychain backend is available now.');
            }
            const buf = Buffer.from(wrapped.keychain, 'base64');
            const b64 = safeStorage.decryptString(buf);
            payload = Buffer.from(b64, 'base64');
        }
        if (master.passphrase?.enabled) {
            if (!passphraseKek) {
                const err = new Error('Vault locked: passphrase required to unwrap encryption key.');
                err.code = 'VAULT_LOCKED';
                throw err;
            }
            // Either payload is the keychain-decrypted (iv|tag|ct) blob, or the wrapped.passphrase entry
            if (!payload) {
                const wp = wrapped.passphrase;
                if (!wp) throw new Error('Wrapped key missing passphrase layer.');
                const iv  = Buffer.from(wp.iv, 'base64');
                const tag = Buffer.from(wp.tag, 'base64');
                const ct  = Buffer.from(wp.ct, 'base64');
                const dec = crypto.createDecipheriv('aes-256-gcm', passphraseKek, iv);
                dec.setAuthTag(tag);
                return Buffer.concat([dec.update(ct), dec.final()]);
            }
            const iv  = payload.subarray(0, IV_LEN);
            const tag = payload.subarray(IV_LEN, IV_LEN + TAG_LEN);
            const ct  = payload.subarray(IV_LEN + TAG_LEN);
            const dec = crypto.createDecipheriv('aes-256-gcm', passphraseKek, iv);
            dec.setAuthTag(tag);
            return Buffer.concat([dec.update(ct), dec.final()]);
        }
        if (!payload) throw new Error('Wrapped key has no recoverable layer.');
        return payload;
    }

    // ── Master metadata ─────────────────────────────────────────────────────
    function loadMaster() {
        const m = readJsonSafe(masterPath);
        if (m && m.format === 'synbio-studio-secrets/v1') return m;
        return null;
    }

    function persistMaster(master) {
        writeJsonAtomic(masterPath, master);
    }

    function freshMasterShell() {
        return {
            format: 'synbio-studio-secrets/v1',
            createdAt: now(),
            updatedAt: now(),
            activeKeyId: null,
            keys: [],            // [{ id, version, createdAt, wrapped, retiredAt }]
            rotations: [],       // [{ at, fromKeyId, toKeyId, reason, by }]
            passphrase: { enabled: false, salt: null, hint: null, updatedAt: null },
            settings: { requireUnlockForSensitive: false, sensitiveSessionMs },
        };
    }

    function newDek() {
        return crypto.randomBytes(32);
    }

    function getActiveDek(master) {
        if (!master.activeKeyId) throw new Error('Vault has no active key.');
        if (dekCache.has(master.activeKeyId)) return { id: master.activeKeyId, key: dekCache.get(master.activeKeyId) };
        const entry = master.keys.find((k) => k.id === master.activeKeyId);
        if (!entry) throw new Error(`Active key ${master.activeKeyId} not found in vault.`);
        const dek = unwrapDek(entry.wrapped, master);
        dekCache.set(entry.id, dek);
        return { id: entry.id, key: dek };
    }

    function getDekById(master, keyId) {
        if (dekCache.has(keyId)) return dekCache.get(keyId);
        const entry = master.keys.find((k) => k.id === keyId);
        if (!entry) throw new Error(`Encryption key ${keyId} not found (data may have been encrypted by a removed vault).`);
        const dek = unwrapDek(entry.wrapped, master);
        dekCache.set(entry.id, dek);
        return dek;
    }

    // ── Bootstrap ───────────────────────────────────────────────────────────
    function bootstrap() {
        let master = loadMaster();
        if (master) return master;

        if (!keychainAvailable) {
            // Cannot create a vault without either keychain or passphrase. Defer:
            // create an empty shell and require the user to enable a passphrase
            // through the UI before any encryption happens.
            master = freshMasterShell();
            persistMaster(master);
            audit('vault-created-deferred', { keychainAvailable, keychainBackend });
            return master;
        }

        master = freshMasterShell();
        const dek = newDek();
        const id  = crypto.randomBytes(KEY_ID_LEN).toString('hex');
        const wrapped = wrapDek(dek, master);
        master.activeKeyId = id;
        master.keys.push({ id, version: 1, createdAt: now(), wrapped, retiredAt: null });
        persistMaster(master);
        dekCache.set(id, dek);
        audit('vault-created', { backend: keychainBackend, activeKeyId: id });
        return master;
    }

    let master = bootstrap();

    // ── Public API ──────────────────────────────────────────────────────────

    function isReady() {
        return Boolean(master && master.activeKeyId);
    }

    function isLocked() {
        if (!master?.passphrase?.enabled) return false;
        return passphraseKek === null;
    }

    function getStatus() {
        return {
            ready:                 isReady(),
            locked:                isLocked(),
            keychainAvailable,
            keychainBackend,
            activeKeyId:           master?.activeKeyId || null,
            keys:                  (master?.keys || []).map((k) => ({
                                       id: k.id,
                                       version: k.version,
                                       createdAt: k.createdAt,
                                       retiredAt: k.retiredAt || null,
                                       active: k.id === master?.activeKeyId,
                                   })),
            rotations:             master?.rotations || [],
            passphraseEnabled:     Boolean(master?.passphrase?.enabled),
            passphraseHint:        master?.passphrase?.hint || null,
            requireUnlockForSensitive: Boolean(master?.settings?.requireUnlockForSensitive),
            sensitiveSessionMs:    master?.settings?.sensitiveSessionMs || sensitiveSessionMs,
            sensitiveUnlockUntil:  sensitiveUnlockUntil,
            sensitiveActive:       Date.now() < sensitiveUnlockUntil,
            createdAt:             master?.createdAt || null,
            updatedAt:             master?.updatedAt || null,
            algorithm:             'AES-256-GCM',
            kdf:                   `PBKDF2-SHA256-${PBKDF2_ITERATIONS}`,
        };
    }

    // ── Passphrase ──────────────────────────────────────────────────────────
    /**
     * Enable or change the passphrase. Re-wraps every DEK with the new
     * passphrase-KEK. If currently locked and a passphrase already exists,
     * the caller must provide `currentPassphrase`.
     */
    function setPassphrase({ currentPassphrase = null, newPassphrase, hint = null }) {
        if (typeof newPassphrase !== 'string' || newPassphrase.length < 8) {
            throw new Error('La contraseña del vault debe tener al menos 8 caracteres.');
        }
        if (master.passphrase?.enabled) {
            // Verify current passphrase first
            const probe = deriveKekFromPassphrase(currentPassphrase || '', master.passphrase.salt);
            const previous = passphraseKek;
            passphraseKek = probe;
            try {
                // Try to unwrap active DEK as proof
                const tmp = unwrapDek(master.keys.find((k) => k.id === master.activeKeyId).wrapped, master);
                tmp.fill(0);
            } catch (err) {
                passphraseKek = previous;
                audit('passphrase-change-failed', { reason: 'wrong-current-passphrase' });
                throw new Error('La contraseña actual es incorrecta.');
            }
        }

        // Pre-load all DEKs in plaintext (so we can re-wrap with new passphrase)
        const plaintext = master.keys.map((entry) => ({ entry, dek: unwrapDek(entry.wrapped, master) }));

        // Set new passphrase + KEK
        const salt = crypto.randomBytes(PBKDF2_SALT_LEN).toString('base64');
        const newKek = deriveKekFromPassphrase(newPassphrase, salt);
        master.passphrase = { enabled: true, salt, hint: hint ? String(hint).slice(0, 80) : null, updatedAt: now() };
        passphraseKek = newKek;

        // Re-wrap every DEK
        for (const { entry, dek } of plaintext) {
            entry.wrapped = wrapDek(dek, master);
            dek.fill(0);
        }
        master.updatedAt = now();
        persistMaster(master);
        audit('passphrase-set', { hint: master.passphrase.hint });
        return getStatus();
    }

    function removePassphrase({ currentPassphrase }) {
        if (!master.passphrase?.enabled) return getStatus();
        if (!keychainAvailable) {
            throw new Error('No se puede eliminar la contraseña: no hay un keychain del SO disponible para custodiar la clave.');
        }
        const previousPassphraseState = master.passphrase;
        const previousKek = passphraseKek;
        const probe = deriveKekFromPassphrase(currentPassphrase || '', master.passphrase.salt);
        passphraseKek = probe;
        let plaintext;
        try {
            plaintext = master.keys.map((entry) => ({ entry, dek: unwrapDek(entry.wrapped, master) }));
        } catch (err) {
            passphraseKek = previousKek;
            audit('passphrase-remove-failed', { reason: 'wrong-passphrase' });
            throw new Error('La contraseña actual es incorrecta.');
        }
        master.passphrase = { enabled: false, salt: null, hint: null, updatedAt: now() };
        passphraseKek = null;
        try {
            for (const { entry, dek } of plaintext) {
                entry.wrapped = wrapDek(dek, master);
                dek.fill(0);
            }
        } catch (err) {
            // Roll back metadata to keep the vault decryptable.
            master.passphrase = previousPassphraseState;
            passphraseKek = previousKek;
            throw err;
        }
        master.updatedAt = now();
        persistMaster(master);
        audit('passphrase-removed');
        return getStatus();
    }

    function unlock(passphrase) {
        if (!master.passphrase?.enabled) return getStatus();
        const candidate = deriveKekFromPassphrase(passphrase || '', master.passphrase.salt);
        const previous = passphraseKek;
        passphraseKek = candidate;
        try {
            const entry = master.keys.find((k) => k.id === master.activeKeyId);
            if (!entry) throw new Error('No active key.');
            const dek = unwrapDek(entry.wrapped, master);
            dekCache.set(entry.id, dek);
        } catch (err) {
            passphraseKek = previous;
            audit('vault-unlock-failed');
            throw new Error('Contraseña incorrecta.');
        }
        audit('vault-unlocked');
        return getStatus();
    }

    function lock() {
        passphraseKek = null;
        for (const buf of dekCache.values()) {
            try { buf.fill(0); } catch (_) {}
        }
        dekCache.clear();
        sensitiveUnlockUntil = 0;
        audit('vault-locked');
        return getStatus();
    }

    // ── Sensitive-data access control ───────────────────────────────────────
    function setRequireUnlockForSensitive(flag) {
        master.settings = master.settings || {};
        master.settings.requireUnlockForSensitive = Boolean(flag);
        master.updatedAt = now();
        persistMaster(master);
        audit('sensitive-policy-changed', { requireUnlockForSensitive: master.settings.requireUnlockForSensitive });
        return getStatus();
    }

    function unlockSensitive(passphrase, ttlMs) {
        if (master.passphrase?.enabled) {
            // Verify passphrase even if vault was already unlocked:
            // sensitive access should always require fresh authentication.
            const probe = deriveKekFromPassphrase(passphrase || '', master.passphrase.salt);
            if (!passphraseKek || !constantTimeEq(probe, passphraseKek)) {
                // Try to use it as a one-shot unlock too:
                try { unlock(passphrase); }
                catch (_) { audit('sensitive-unlock-failed'); throw new Error('Contraseña incorrecta.'); }
            }
        } else if (master.settings?.requireUnlockForSensitive) {
            throw new Error('No hay una contraseña configurada; activa una contraseña para usar el control de acceso a datos sensibles.');
        }
        const ms = Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : (master.settings?.sensitiveSessionMs || sensitiveSessionMs);
        sensitiveUnlockUntil = Date.now() + ms;
        audit('sensitive-unlocked', { ttlMs: ms });
        return getStatus();
    }

    function lockSensitive() {
        sensitiveUnlockUntil = 0;
        audit('sensitive-locked');
        return getStatus();
    }

    function assertSensitiveAccess(reason) {
        if (!master.settings?.requireUnlockForSensitive) return;
        if (Date.now() >= sensitiveUnlockUntil) {
            audit('sensitive-access-denied', { reason: String(reason || 'unknown') });
            const err = new Error('Acceso a datos sensibles bloqueado: introduce la contraseña del vault para desbloquear temporalmente.');
            err.code = 'SENSITIVE_LOCKED';
            throw err;
        }
        audit('sensitive-access-granted', { reason: String(reason || 'unknown') });
    }

    async function withSensitiveAccess(reason, fn) {
        assertSensitiveAccess(reason);
        return fn();
    }

    // ── Envelope encryption ─────────────────────────────────────────────────
    function ensureUsable() {
        if (!isReady()) throw new Error('El vault no está inicializado todavía.');
        if (isLocked())  {
            const err = new Error('El vault está bloqueado: introduce la contraseña.');
            err.code = 'VAULT_LOCKED';
            throw err;
        }
    }

    function encrypt(buffer, opts = {}) {
        ensureUsable();
        const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
        const { id, key } = getActiveDek(master);
        const iv = crypto.randomBytes(IV_LEN);
        const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
        const ct  = Buffer.concat([cipher.update(data), cipher.final()]);
        const tag = cipher.getAuthTag();
        const idBuf = Buffer.from(id, 'hex');
        const verBuf = Buffer.from([VERSION]);
        if (opts.audit) audit('encrypt', { keyId: id, bytes: data.length, label: String(opts.audit).slice(0, 80) });
        return Buffer.concat([MAGIC, verBuf, idBuf, iv, tag, ct]);
    }

    function decrypt(buffer, opts = {}) {
        if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(buffer);
        if (buffer.length < HEADER_LEN || !buffer.subarray(0, MAGIC.length).equals(MAGIC)) {
            throw new Error('Cipher envelope inválido o no cifrado.');
        }
        ensureUsable();
        const ver = buffer.readUInt8(MAGIC.length);
        if (ver !== VERSION) throw new Error(`Versión de envelope no soportada: ${ver}`);
        const idStart = MAGIC.length + 1;
        const id = buffer.subarray(idStart, idStart + KEY_ID_LEN).toString('hex');
        const iv  = buffer.subarray(idStart + KEY_ID_LEN, idStart + KEY_ID_LEN + IV_LEN);
        const tag = buffer.subarray(idStart + KEY_ID_LEN + IV_LEN, idStart + KEY_ID_LEN + IV_LEN + TAG_LEN);
        const ct  = buffer.subarray(idStart + KEY_ID_LEN + IV_LEN + TAG_LEN);
        const key = getDekById(master, id);
        const dec = crypto.createDecipheriv('aes-256-gcm', key, iv);
        dec.setAuthTag(tag);
        const out = Buffer.concat([dec.update(ct), dec.final()]);
        if (opts.audit) audit('decrypt', { keyId: id, bytes: out.length, label: String(opts.audit).slice(0, 80) });
        return out;
    }

    function isEnvelope(buffer) {
        return Buffer.isBuffer(buffer)
            && buffer.length >= HEADER_LEN
            && buffer.subarray(0, MAGIC.length).equals(MAGIC);
    }

    function encryptJson(value, opts) { return encrypt(Buffer.from(JSON.stringify(value), 'utf8'), opts); }
    function decryptJson(buffer, opts) { return JSON.parse(decrypt(buffer, opts).toString('utf8')); }

    // ── Key rotation ────────────────────────────────────────────────────────
    function rotateKey({ reason = 'manual', by = 'user' } = {}) {
        ensureUsable();
        const previousId = master.activeKeyId;
        const dek = newDek();
        const id  = crypto.randomBytes(KEY_ID_LEN).toString('hex');
        const wrapped = wrapDek(dek, master);
        const previousVersion = (master.keys.find((k) => k.id === previousId)?.version || 0);
        master.keys.push({ id, version: previousVersion + 1, createdAt: now(), wrapped, retiredAt: null });
        // Mark previous as retired (still kept for decryption).
        const prev = master.keys.find((k) => k.id === previousId);
        if (prev) prev.retiredAt = now();
        master.activeKeyId = id;
        master.rotations.push({ at: now(), fromKeyId: previousId, toKeyId: id, reason: String(reason).slice(0, 200), by: String(by).slice(0, 80) });
        master.updatedAt = now();
        persistMaster(master);
        dekCache.set(id, dek);
        audit('key-rotated', { fromKeyId: previousId, toKeyId: id, reason });
        return getStatus();
    }

    /**
     * Decrypt-then-encrypt a raw envelope under the active key. Used by stores
     * to lazily rewrap data on next write so the old key can eventually be
     * retired entirely (caller decides when).
     */
    function reencrypt(buffer, opts) {
        const plain = decrypt(buffer, opts);
        try { return encrypt(plain, opts); }
        finally { plain.fill(0); }
    }

    return {
        // Crypto
        encrypt, decrypt, encryptJson, decryptJson, isEnvelope, reencrypt,

        // Lifecycle
        getStatus, isReady, isLocked,
        setPassphrase, removePassphrase, unlock, lock,

        // Sensitive-data access
        setRequireUnlockForSensitive, unlockSensitive, lockSensitive,
        assertSensitiveAccess, withSensitiveAccess,

        // Rotation + audit
        rotateKey, readAudit,
    };
}

module.exports = { createSecretsManager };
