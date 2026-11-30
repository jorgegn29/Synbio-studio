const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let sentryMain = null;
try {
    sentryMain = require('@sentry/electron/main');
} catch (_) {
    sentryMain = null;
}

const DEFAULT_STATE = {
    consentAsked: false,
    analyticsEnabled: false,
    crashReportingEnabled: false,
    userId: '',
    lastUpdatedAt: null,
    lastEventAt: null,
    usage: {
        totalEvents: 0,
        tools: {},
        organisms: {},
        errors: {
            total: 0,
            byContext: {},
        },
    },
};

function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
}

function createTelemetryManager({
    appName,
    appVersion,
    userDataPath,
    app,
    net,
    isDev,
    secretsManager = null,
}) {
    const settingsPath    = path.join(userDataPath, 'telemetry-settings.json');
    const settingsEncPath = path.join(userDataPath, 'telemetry-settings.json.enc');
    const analyticsEndpoint = String(process.env.SYNBIO_ANALYTICS_ENDPOINT || '').trim();
    const sentryDsn = String(process.env.SENTRY_DSN || '').trim();

    function encryptionActive() {
        try { return Boolean(secretsManager && secretsManager.isReady() && !secretsManager.isLocked()); }
        catch (_) { return false; }
    }

    let state = loadState();
    let sentryInitialized = false;

    if (!state.userId) {
        state.userId = crypto.randomUUID();
        persistState();
    }

    function loadState() {
        try {
            let parsed = null;
            if (fs.existsSync(settingsEncPath) && secretsManager) {
                try {
                    const buf = fs.readFileSync(settingsEncPath);
                    parsed = secretsManager.decryptJson(buf, { audit: 'telemetry:open' });
                } catch (err) {
                    console.warn('[Telemetry] Failed to decrypt settings:', err.message);
                    parsed = null;
                }
            } else if (fs.existsSync(settingsPath)) {
                parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
            }
            if (!parsed) return cloneState(DEFAULT_STATE);
            return {
                ...cloneState(DEFAULT_STATE),
                ...parsed,
                usage: {
                    ...cloneState(DEFAULT_STATE).usage,
                    ...(parsed.usage || {}),
                    errors: {
                        ...cloneState(DEFAULT_STATE).usage.errors,
                        ...((parsed.usage && parsed.usage.errors) || {}),
                    },
                },
            };
        } catch (_) {
            return cloneState(DEFAULT_STATE);
        }
    }

    function persistState() {
        state.lastUpdatedAt = new Date().toISOString();
        if (encryptionActive()) {
            const envelope = secretsManager.encryptJson(state, { audit: 'telemetry:write' });
            const tmp = `${settingsEncPath}.tmp-${process.pid}`;
            fs.writeFileSync(tmp, envelope, { mode: 0o600 });
            try { fs.chmodSync(tmp, 0o600); } catch (_) {}
            fs.renameSync(tmp, settingsEncPath);
            if (fs.existsSync(settingsPath)) {
                try { fs.unlinkSync(settingsPath); } catch (_) {}
            }
        } else {
            fs.writeFileSync(settingsPath, JSON.stringify(state, null, 2), 'utf-8');
        }
    }

    function ensureSentry() {
        if (sentryInitialized || !sentryMain || !sentryDsn || !state.crashReportingEnabled) return;
        sentryMain.init({
            dsn: sentryDsn,
            environment: isDev ? 'development' : 'production',
            release: `${appName}@${appVersion}`,
            enableRendererProcessCrashReports: false,
        });
        if (state.userId) {
            sentryMain.setUser({ id: state.userId });
        }
        sentryInitialized = true;
    }

    function sanitizePayload(payload) {
        if (!payload || typeof payload !== 'object') return {};
        const sanitized = {};
        for (const [key, value] of Object.entries(payload)) {
            if (value == null) continue;
            if (typeof value === 'string') {
                sanitized[key] = value.slice(0, 200);
            } else if (typeof value === 'number' || typeof value === 'boolean') {
                sanitized[key] = value;
            } else if (Array.isArray(value)) {
                sanitized[key] = value.slice(0, 12).map((entry) => String(entry).slice(0, 120));
            } else {
                sanitized[key] = JSON.stringify(value).slice(0, 500);
            }
        }
        return sanitized;
    }

    function incrementBucket(bucket, key) {
        if (!key) return;
        bucket[key] = (bucket[key] || 0) + 1;
    }

    function getPublicState() {
        return {
            consentAsked: state.consentAsked,
            analyticsEnabled: state.analyticsEnabled,
            crashReportingEnabled: state.crashReportingEnabled,
            telemetryAvailable: Boolean(analyticsEndpoint || sentryDsn),
            analyticsEndpointConfigured: Boolean(analyticsEndpoint),
            sentryConfigured: Boolean(sentryDsn),
            lastUpdatedAt: state.lastUpdatedAt,
            lastEventAt: state.lastEventAt,
            usage: cloneState(state.usage),
        };
    }

    function updateConsent(nextState = {}) {
        state.consentAsked = true;
        if (typeof nextState.analyticsEnabled === 'boolean') {
            state.analyticsEnabled = nextState.analyticsEnabled;
        }
        if (typeof nextState.crashReportingEnabled === 'boolean') {
            state.crashReportingEnabled = nextState.crashReportingEnabled;
        }
        if (!state.analyticsEnabled) {
            state.usage.totalEvents = 0;
            state.usage.tools = {};
            state.usage.organisms = {};
        }
        if (!state.crashReportingEnabled) {
            state.usage.errors = { total: 0, byContext: {} };
        }
        persistState();
        ensureSentry();
        return getPublicState();
    }

    function sendAnalytics(eventName, payload) {
        if (!analyticsEndpoint || !state.analyticsEnabled || !net) return;
        const request = net.request({
            method: 'POST',
            url: analyticsEndpoint,
        });
        request.setHeader('Content-Type', 'application/json; charset=utf-8');
        request.on('error', () => {});
        request.write(JSON.stringify({
            appName,
            appVersion,
            userId: state.userId,
            eventName,
            occurredAt: new Date().toISOString(),
            platform: process.platform,
            arch: process.arch,
            payload,
        }));
        request.end();
    }

    function trackEvent(eventName, payload = {}) {
        const sanitizedPayload = sanitizePayload(payload);
        if (!state.analyticsEnabled) {
            return { success: false, skipped: true, reason: 'analytics-disabled' };
        }

        state.lastEventAt = new Date().toISOString();
        state.usage.totalEvents += 1;
        if (sanitizedPayload.tool) incrementBucket(state.usage.tools, sanitizedPayload.tool);
        if (sanitizedPayload.organism) incrementBucket(state.usage.organisms, sanitizedPayload.organism);
        persistState();
        sendAnalytics(eventName, sanitizedPayload);
        return { success: true };
    }

    function captureWithSentry(error, extras = {}) {
        if (!state.crashReportingEnabled) return;
        ensureSentry();
        if (!sentryInitialized || !sentryMain) return;
        sentryMain.withScope((scope) => {
            scope.setExtras(sanitizePayload(extras));
            sentryMain.captureException(error instanceof Error ? error : new Error(String(error)));
        });
    }

    function normalizeError(errorLike, fallbackMessage) {
        if (errorLike instanceof Error) return errorLike;
        if (errorLike && typeof errorLike === 'object') {
            const normalized = new Error(String(errorLike.message || fallbackMessage || 'Unknown error'));
            if (errorLike.name) normalized.name = String(errorLike.name);
            if (errorLike.stack) normalized.stack = String(errorLike.stack);
            return normalized;
        }
        return new Error(String(errorLike || fallbackMessage || 'Unknown error'));
    }

    function reportError(context, errorLike, extras = {}) {
        if (!state.crashReportingEnabled) {
            return { success: false, skipped: true, reason: 'crash-reporting-disabled' };
        }

        const error = normalizeError(errorLike, context);
        state.lastEventAt = new Date().toISOString();
        state.usage.errors.total += 1;
        incrementBucket(state.usage.errors.byContext, String(context || 'unknown').slice(0, 120));
        persistState();
        captureWithSentry(error, { context, ...extras });
        return { success: true };
    }

    function attachProcessHandlers() {
        process.on('uncaughtException', (error) => {
            reportError('main-uncaught-exception', error, { process: 'main' });
        });
        process.on('unhandledRejection', (reason) => {
            reportError('main-unhandled-rejection', reason, { process: 'main' });
        });
        if (app && typeof app.on === 'function') {
            app.on('render-process-gone', (_event, webContents, details) => {
                reportError('renderer-process-gone', new Error(details.reason || 'Renderer process gone'), {
                    exitCode: details.exitCode,
                    reason: details.reason,
                    url: webContents?.getURL?.() || '',
                });
            });
            app.on('child-process-gone', (_event, details) => {
                reportError('child-process-gone', new Error(details.type || 'Child process gone'), details);
            });
        }
    }

    attachProcessHandlers();
    ensureSentry();

    return {
        getState: getPublicState,
        updateConsent,
        trackEvent,
        reportError,
    };
}

module.exports = {
    createTelemetryManager,
};