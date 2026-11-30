const fs = require('fs');
const path = require('path');

const SUPPORTED_KEYS = new Set(['SENTRY_DSN', 'SYNBIO_ANALYTICS_ENDPOINT']);

function parseEnvLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed || trimmed.startsWith('#')) return null;

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex <= 0) return null;

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if (!SUPPORTED_KEYS.has(key)) return null;

    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
    }

    return { key, value };
}

function loadEnvFile(filePath) {
    if (!filePath || !fs.existsSync(filePath)) return false;

    const content = fs.readFileSync(filePath, 'utf-8');
    for (const line of content.split(/\r?\n/)) {
        const parsed = parseEnvLine(line);
        if (!parsed) continue;
        if (!process.env[parsed.key]) {
            process.env[parsed.key] = parsed.value;
        }
    }
    return true;
}

function loadRuntimeEnv() {
    const candidateDirs = [
        process.cwd(),
        path.dirname(process.execPath || ''),
        __dirname,
        path.resolve(__dirname, '..', '..'),
    ].filter(Boolean);

    const explicitEnvFile = process.env.SYNBIO_ENV_FILE ? path.resolve(process.env.SYNBIO_ENV_FILE) : null;
    const candidateFiles = [];

    if (explicitEnvFile) candidateFiles.push(explicitEnvFile);
    for (const dir of candidateDirs) {
        candidateFiles.push(path.join(dir, '.env.local'));
        candidateFiles.push(path.join(dir, '.env'));
    }

    for (const filePath of candidateFiles) {
        loadEnvFile(filePath);
    }

    return {
        sentryConfigured: Boolean(process.env.SENTRY_DSN),
        analyticsConfigured: Boolean(process.env.SYNBIO_ANALYTICS_ENDPOINT),
    };
}

module.exports = {
    loadRuntimeEnv,
};