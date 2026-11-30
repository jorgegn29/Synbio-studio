// ============================================================================
// SynBio Studio — Security / Data-at-Rest Engine
// ----------------------------------------------------------------------------
// Wires the "🔐 Seguridad de datos en reposo" group inside the Settings panel
// to the main-process secrets-manager via the IPC bridge exposed by preload.js.
// ============================================================================
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);

    function renderBrowserFallback() {
        const badge = $('securityVaultBadge');
        const summary = $('securityVaultSummary');
        const unlockBox = $('securityVaultUnlock');
        const rotations = $('securityRotationsSummary');
        if (badge) {
            badge.textContent = 'MODO NAVEGADOR';
            badge.style.background = '#30363d';
            badge.style.color = '#79c0ff';
        }
        if (summary) {
            summary.innerHTML = 'El vault cifrado requiere la app Electron y no esta disponible en runtime <code>file://</code>. Los datos locales de esta sesion se mantienen en el sandbox del navegador.';
        }
        if (unlockBox) unlockBox.style.display = 'none';
        if (rotations) rotations.textContent = 'Rotacion de claves no disponible en modo navegador.';
        ['securityManagePassphraseBtn', 'securityRotateKeyBtn', 'securityLockNowBtn', 'securityViewAuditBtn', 'securitySensitivePolicy'].forEach((id) => {
            const el = $(id);
            if (!el) return;
            el.disabled = true;
            el.style.opacity = '0.5';
            el.style.cursor = 'not-allowed';
        });
    }

    if (!window.synbio || typeof window.synbio.securityGetStatus !== 'function') {
        console.info('[Security] IPC bridge not available — browser fallback enabled.');
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', renderBrowserFallback);
        } else {
            renderBrowserFallback();
        }
        return;
    }

    let cachedStatus = null;

    // ── Modal helpers ────────────────────────────────────────────────────
    function openModal(html) {
        return new Promise((resolve) => {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;background:rgba(1,4,9,.75);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);';
            overlay.innerHTML = `
                <div role="dialog" aria-modal="true" style="background:#0d1117;border:1px solid #30363d;border-radius:12px;padding:20px;max-width:520px;width:92%;color:#e6edf3;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;box-shadow:0 16px 48px rgba(0,0,0,.5);">
                    ${html}
                </div>`;
            document.body.appendChild(overlay);
            const close = (value) => { overlay.remove(); resolve(value); };
            overlay.addEventListener('click', (e) => { if (e.target === overlay) close(null); });
            overlay.querySelector('[data-cancel]')?.addEventListener('click', () => close(null));
            overlay.querySelector('[data-submit]')?.addEventListener('click', () => {
                const fields = {};
                overlay.querySelectorAll('input,textarea,select').forEach((el) => {
                    if (el.name) fields[el.name] = el.type === 'checkbox' ? el.checked : el.value;
                });
                close(fields);
            });
            const firstInput = overlay.querySelector('input,textarea');
            if (firstInput) firstInput.focus();
        });
    }

    function toast(message, kind = 'info') {
        const colors = { info: '#58a6ff', ok: '#3fb950', warn: '#d29922', error: '#f85149' };
        const t = document.createElement('div');
        t.style.cssText = `position:fixed;bottom:24px;right:24px;background:#161b22;border:1px solid ${colors[kind] || colors.info};color:${colors[kind] || colors.info};padding:10px 14px;border-radius:8px;font-size:12px;z-index:10000;box-shadow:0 6px 24px rgba(0,0,0,.4);max-width:380px;`;
        t.textContent = message;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 4500);
    }

    // ── Status rendering ─────────────────────────────────────────────────
    function fmtDate(iso) {
        if (!iso) return '—';
        try { return new Date(iso).toLocaleString(); } catch (_) { return String(iso); }
    }

    function renderStatus(s) {
        cachedStatus = s;
        const badge = $('securityVaultBadge');
        const summary = $('securityVaultSummary');
        const unlockBox = $('securityVaultUnlock');
        const sensitive = $('securitySensitivePolicy');
        const rotations = $('securityRotationsSummary');
        if (!badge || !summary) return;

        if (!s || s.error) {
            badge.textContent = 'NO DISPONIBLE';
            badge.style.background = '#f85149'; badge.style.color = '#0d1117';
            summary.textContent = s?.error || 'El gestor de secretos no está disponible.';
            unlockBox.style.display = 'none';
            return;
        }

        // Badge
        if (s.locked) {
            badge.textContent = 'BLOQUEADO';
            badge.style.background = '#f85149'; badge.style.color = '#0d1117';
        } else if (!s.ready) {
            badge.textContent = 'NO INICIALIZADO';
            badge.style.background = '#d29922'; badge.style.color = '#0d1117';
        } else {
            badge.textContent = 'ACTIVO';
            badge.style.background = '#3fb950'; badge.style.color = '#0d1117';
        }

        const backendLabel = ({
            keychain: 'Keychain (macOS)',
            dpapi: 'DPAPI (Windows)',
            kwallet5: 'KWallet 5 (Linux)',
            'gnome-libsecret': 'libsecret (Linux)',
            basic_text: 'plaintext (sin keychain)',
            unknown: 'desconocido',
            unavailable: 'no disponible',
        })[s.keychainBackend] || s.keychainBackend || 'desconocido';

        const passphraseLine = s.passphraseEnabled
            ? `<span style="color:#3fb950;">●</span> Contraseña activa${s.passphraseHint ? ` (pista: <em>${escapeHtml(s.passphraseHint)}</em>)` : ''}`
            : `<span style="color:#8b949e;">○</span> Sin contraseña adicional`;

        const sensitiveLine = s.requireUnlockForSensitive
            ? (s.sensitiveActive
                ? `<span style="color:#3fb950;">●</span> Acceso a datos sensibles desbloqueado hasta ${fmtDate(new Date(s.sensitiveUnlockUntil).toISOString())}`
                : `<span style="color:#d29922;">●</span> Acceso a datos sensibles bloqueado`)
            : `<span style="color:#8b949e;">○</span> Acceso a datos sensibles sin restricción adicional`;

        summary.innerHTML = `
            <div><strong>Backend keychain:</strong> ${escapeHtml(backendLabel)} ${s.keychainAvailable ? '' : '<span style="color:#d29922;">(no disponible)</span>'}</div>
            <div><strong>Algoritmo:</strong> ${escapeHtml(s.algorithm || 'AES-256-GCM')} · <strong>KDF:</strong> ${escapeHtml(s.kdf || '—')}</div>
            <div><strong>Clave activa:</strong> <code style="font-size:11px;">${(s.activeKeyId || '').slice(0, 16) || '—'}…</code> · ${s.keys?.length || 0} clave(s) en custodia</div>
            <div>${passphraseLine}</div>
            <div>${sensitiveLine}</div>
            <div style="color:#6e7681;font-size:11px;margin-top:4px;">Vault creado: ${fmtDate(s.createdAt)} · Última actualización: ${fmtDate(s.updatedAt)}</div>
        `;

        unlockBox.style.display = s.locked ? 'block' : 'none';
        if (sensitive) sensitive.checked = Boolean(s.requireUnlockForSensitive);

        if (rotations) {
            const last = (s.rotations || []).slice(-3).reverse();
            if (last.length === 0) {
                rotations.textContent = 'Sin rotaciones registradas todavía.';
            } else {
                rotations.innerHTML = '<strong>Últimas rotaciones:</strong><br>' + last.map((r) =>
                    `· ${fmtDate(r.at)} — ${escapeHtml(r.reason || 'sin motivo')} <span style="color:#6e7681;">(${(r.fromKeyId || '').slice(0,8)}… → ${(r.toKeyId || '').slice(0,8)}…)</span>`
                ).join('<br>');
            }
        }

        // Disable destructive buttons if vault not ready / locked
        const disabled = !s.ready || s.locked;
        ['securityRotateKeyBtn', 'securityLockNowBtn'].forEach((id) => {
            const btn = $(id);
            if (btn) btn.disabled = disabled;
            if (btn) btn.style.opacity = disabled ? '0.5' : '1';
        });
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    async function refresh() {
        try {
            const status = await window.synbio.securityGetStatus();
            renderStatus(status);
        } catch (err) {
            console.error('[Security] getStatus failed:', err);
        }
    }

    // ── Actions ─────────────────────────────────────────────────────────
    async function onUnlock() {
        const value = $('securityUnlockInput')?.value || '';
        if (!value) return toast('Introduce la contraseña.', 'warn');
        const result = await window.synbio.securityUnlock(value);
        if (result?.success) {
            $('securityUnlockInput').value = '';
            toast('Vault desbloqueado.', 'ok');
            renderStatus(result.status);
        } else {
            toast(result?.error || 'No se pudo desbloquear.', 'error');
        }
    }

    async function onLockNow() {
        const result = await window.synbio.securityLock();
        if (result?.success) {
            toast('Vault bloqueado. Las próximas operaciones requerirán la contraseña.', 'ok');
            renderStatus(result.status);
        }
    }

    async function onManagePassphrase() {
        const hasPass = Boolean(cachedStatus?.passphraseEnabled);
        const fields = await openModal(`
            <h3 style="margin:0 0 12px;font-size:16px;">${hasPass ? 'Cambiar' : 'Configurar'} contraseña del vault</h3>
            <p style="font-size:12px;color:#8b949e;margin:0 0 12px;line-height:1.5;">
                Esta contraseña deriva una segunda clave (PBKDF2-SHA256, 250 000 iteraciones) que envuelve la clave de cifrado.
                Sin ella nadie podrá descifrar tus datos aunque copie tu carpeta de usuario o tu llavero del SO.
                ${hasPass ? '<strong style="color:#d29922;">Si la olvidas, los datos cifrados quedan irrecuperables.</strong>' : ''}
            </p>
            ${hasPass ? `
                <label style="display:block;font-size:11px;color:#8b949e;margin-bottom:4px;">Contraseña actual</label>
                <input type="password" name="currentPassphrase" style="width:100%;background:#0d1117;border:1px solid #30363d;color:#e6edf3;border-radius:6px;padding:8px;margin-bottom:10px;">
            ` : ''}
            <label style="display:block;font-size:11px;color:#8b949e;margin-bottom:4px;">Nueva contraseña (mín. 8 caracteres)</label>
            <input type="password" name="newPassphrase" style="width:100%;background:#0d1117;border:1px solid #30363d;color:#e6edf3;border-radius:6px;padding:8px;margin-bottom:10px;">
            <label style="display:block;font-size:11px;color:#8b949e;margin-bottom:4px;">Pista (opcional, no es la contraseña)</label>
            <input type="text" name="hint" maxlength="80" style="width:100%;background:#0d1117;border:1px solid #30363d;color:#e6edf3;border-radius:6px;padding:8px;margin-bottom:14px;">
            <div style="display:flex;gap:8px;justify-content:flex-end;">
                ${hasPass ? '<button data-cancel style="border:1px solid #f85149;background:#161b22;color:#f85149;border-radius:6px;padding:8px 12px;cursor:pointer;" id="securityRemovePassBtn">Quitar contraseña</button>' : ''}
                <button data-cancel style="border:1px solid #30363d;background:#161b22;color:#e6edf3;border-radius:6px;padding:8px 12px;cursor:pointer;">Cancelar</button>
                <button data-submit style="border:1px solid #3fb950;background:#3fb950;color:#0d1117;border-radius:6px;padding:8px 14px;cursor:pointer;font-weight:600;">${hasPass ? 'Cambiar' : 'Activar'}</button>
            </div>
        `);
        if (!fields) return;
        if (!fields.newPassphrase || fields.newPassphrase.length < 8) {
            return toast('La contraseña debe tener al menos 8 caracteres.', 'warn');
        }
        const result = await window.synbio.securitySetPassphrase({
            currentPassphrase: fields.currentPassphrase || null,
            newPassphrase: fields.newPassphrase,
            hint: fields.hint || null,
        });
        if (result?.success) {
            toast('Contraseña aplicada. El vault está protegido.', 'ok');
            renderStatus(result.status);
        } else {
            toast(result?.error || 'No se pudo aplicar la contraseña.', 'error');
        }
    }

    async function onRotateKey() {
        const fields = await openModal(`
            <h3 style="margin:0 0 12px;font-size:16px;">🔁 Rotar clave de cifrado</h3>
            <p style="font-size:12px;color:#8b949e;margin:0 0 12px;line-height:1.5;">
                Se generará una nueva clave AES-256 que se usará para todas las escrituras nuevas.
                Las claves anteriores quedan archivadas para descifrar datos antiguos.
                Los próximos guardados de SQLite, sesión de colaboración, telemetría y caché de secuencias usarán automáticamente la nueva clave.
            </p>
            <label style="display:block;font-size:11px;color:#8b949e;margin-bottom:4px;">Motivo de la rotación (queda en el registro de auditoría)</label>
            <textarea name="reason" rows="3" placeholder="p.ej. Rotación trimestral de claves" style="width:100%;background:#0d1117;border:1px solid #30363d;color:#e6edf3;border-radius:6px;padding:8px;margin-bottom:14px;font-family:inherit;"></textarea>
            <div style="display:flex;gap:8px;justify-content:flex-end;">
                <button data-cancel style="border:1px solid #30363d;background:#161b22;color:#e6edf3;border-radius:6px;padding:8px 12px;cursor:pointer;">Cancelar</button>
                <button data-submit style="border:1px solid #58a6ff;background:#58a6ff;color:#0d1117;border-radius:6px;padding:8px 14px;cursor:pointer;font-weight:600;">Rotar ahora</button>
            </div>
        `);
        if (!fields) return;
        const result = await window.synbio.securityRotateKey({ reason: fields.reason || 'manual', by: 'studio-ui' });
        if (result?.success) {
            toast('Clave rotada correctamente.', 'ok');
            renderStatus(result.status);
        } else {
            toast(result?.error || 'No se pudo rotar la clave.', 'error');
        }
    }

    async function onSensitivePolicyChange(e) {
        const flag = Boolean(e.target.checked);
        const result = await window.synbio.securitySetSensitivePolicy(flag);
        if (result?.success) {
            renderStatus(result.status);
            toast(flag ? 'Acceso a datos sensibles bloqueado por defecto.' : 'Restricción de datos sensibles desactivada.', 'ok');
        } else {
            e.target.checked = !flag;
            toast(result?.error || 'No se pudo cambiar la política.', 'error');
        }
    }

    async function onViewAudit() {
        const result = await window.synbio.securityGetAudit({ limit: 200 });
        if (!result?.success) {
            return toast(result?.error || 'No se pudo leer el registro.', 'error');
        }
        const entries = result.entries || [];
        const rows = entries.slice().reverse().map((e) => `
            <tr>
                <td style="padding:4px 8px;color:#8b949e;font-family:monospace;font-size:11px;white-space:nowrap;">${escapeHtml(e.ts || '')}</td>
                <td style="padding:4px 8px;color:#58a6ff;font-weight:600;">${escapeHtml(e.event || '')}</td>
                <td style="padding:4px 8px;color:#c9d1d9;font-family:monospace;font-size:11px;">${escapeHtml(JSON.stringify(Object.fromEntries(Object.entries(e).filter(([k]) => !['ts','event','pid'].includes(k)))))}</td>
            </tr>
        `).join('');
        await openModal(`
            <h3 style="margin:0 0 12px;font-size:16px;">📋 Registro de auditoría del vault</h3>
            <p style="font-size:12px;color:#8b949e;margin:0 0 10px;">Últimos ${entries.length} eventos. El registro completo es append-only en <code>userData/.secrets/audit.log</code>.</p>
            <div style="max-height:380px;overflow:auto;border:1px solid #30363d;border-radius:6px;">
                <table style="width:100%;border-collapse:collapse;font-size:12px;">
                    <thead style="position:sticky;top:0;background:#161b22;">
                        <tr>
                            <th style="text-align:left;padding:6px 8px;color:#8b949e;font-weight:600;">Timestamp</th>
                            <th style="text-align:left;padding:6px 8px;color:#8b949e;font-weight:600;">Evento</th>
                            <th style="text-align:left;padding:6px 8px;color:#8b949e;font-weight:600;">Detalles</th>
                        </tr>
                    </thead>
                    <tbody>${rows || '<tr><td colspan="3" style="padding:12px;text-align:center;color:#6e7681;">Sin eventos registrados.</td></tr>'}</tbody>
                </table>
            </div>
            <div style="display:flex;justify-content:flex-end;margin-top:14px;">
                <button data-cancel style="border:1px solid #30363d;background:#161b22;color:#e6edf3;border-radius:6px;padding:8px 14px;cursor:pointer;">Cerrar</button>
            </div>
        `);
    }

    // ── Bootstrap ────────────────────────────────────────────────────────
    function init() {
        $('securityUnlockBtn')?.addEventListener('click', onUnlock);
        $('securityUnlockInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') onUnlock(); });
        $('securityManagePassphraseBtn')?.addEventListener('click', onManagePassphrase);
        $('securityRotateKeyBtn')?.addEventListener('click', onRotateKey);
        $('securityLockNowBtn')?.addEventListener('click', onLockNow);
        $('securityViewAuditBtn')?.addEventListener('click', onViewAudit);
        $('securitySensitivePolicy')?.addEventListener('change', onSensitivePolicyChange);
        refresh();
        // Refresh when the user opens the Settings panel.
        const settingsIcon = document.querySelector('[data-panel="settings"]');
        if (settingsIcon) settingsIcon.addEventListener('click', () => setTimeout(refresh, 150));
        // Periodic refresh so sensitive-unlock countdown reflects reality.
        setInterval(refresh, 30000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
