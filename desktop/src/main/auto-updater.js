const fs = require('fs');
const path = require('path');
const { app, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');

function getUpdaterDisabledReason(isDev) {
  if (isDev) return 'dev-mode-disabled';
  if (!app.isPackaged) return 'packaged-build-required';
  if (process.env.SYNBIO_DISABLE_AUTO_UPDATE === '1') return 'disabled-by-env';

  const updateConfigPath = path.join(process.resourcesPath || '', 'app-update.yml');
  if (!fs.existsSync(updateConfigPath)) return 'updater-config-missing';

  return null;
}

function parseReleaseNotes(releaseNotes) {
  if (!releaseNotes) return '';
  if (typeof releaseNotes === 'string') return releaseNotes.trim();
  if (Array.isArray(releaseNotes)) {
    return releaseNotes
      .map((entry) => {
        if (!entry) return '';
        const version = entry.version ? `v${entry.version}` : 'Release';
        const note = typeof entry.note === 'string' ? entry.note.trim() : '';
        return note ? `${version}\n${note}` : version;
      })
      .filter(Boolean)
      .join('\n\n');
  }
  return '';
}

function createAutoUpdateManager({ appName, isDev, onStateChange, onError, getMainWindow }) {
  const disabledReason = getUpdaterDisabledReason(isDev);
  let lastState = {
    available: false,
    checking: false,
    downloading: false,
    downloaded: false,
    disabled: Boolean(disabledReason),
    disabledReason,
    updateInfo: null,
    progress: null,
    error: null,
    lastCheckedAt: null,
  };

  function emitState(patch = {}) {
    lastState = {
      ...lastState,
      ...patch,
    };
    if (typeof onStateChange === 'function') onStateChange(lastState);
  }

  function emitError(error) {
    const message = error?.message || String(error || 'Unknown updater error');
    emitState({
      checking: false,
      downloading: false,
      error: message,
      lastCheckedAt: new Date().toISOString(),
    });
    if (typeof onError === 'function') onError(message, error);
  }

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.disableWebInstaller = false;
  autoUpdater.logger = console;

  autoUpdater.on('checking-for-update', () => {
    emitState({
      checking: true,
      downloading: false,
      error: null,
      lastCheckedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('update-available', (info) => {
    emitState({
      checking: false,
      available: true,
      downloaded: false,
      downloading: false,
      error: null,
      updateInfo: {
        version: info?.version || '',
        releaseDate: info?.releaseDate || '',
        files: Array.isArray(info?.files) ? info.files : [],
        stagingPercentage: info?.stagingPercentage,
        releaseName: info?.releaseName || '',
        releaseNotes: parseReleaseNotes(info?.releaseNotes),
      },
    });
  });

  autoUpdater.on('update-not-available', (info) => {
    emitState({
      checking: false,
      available: false,
      downloaded: false,
      downloading: false,
      error: null,
      progress: null,
      updateInfo: info ? {
        version: info.version || app.getVersion(),
        releaseDate: info.releaseDate || '',
        files: Array.isArray(info.files) ? info.files : [],
        releaseName: info.releaseName || '',
        releaseNotes: parseReleaseNotes(info.releaseNotes),
      } : null,
      lastCheckedAt: new Date().toISOString(),
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    emitState({
      downloading: true,
      progress: {
        percent: Number(progress?.percent || 0),
        bytesPerSecond: Number(progress?.bytesPerSecond || 0),
        transferred: Number(progress?.transferred || 0),
        total: Number(progress?.total || 0),
      },
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    emitState({
      downloading: false,
      downloaded: true,
      available: true,
      progress: { percent: 100, bytesPerSecond: 0, transferred: 0, total: 0 },
      updateInfo: {
        version: info?.version || '',
        releaseDate: info?.releaseDate || '',
        files: Array.isArray(info?.files) ? info.files : [],
        releaseName: info?.releaseName || '',
        releaseNotes: parseReleaseNotes(info?.releaseNotes),
      },
    });
  });

  autoUpdater.on('error', emitError);

  async function checkForUpdates() {
    if (disabledReason) {
      emitState({
        checking: false,
        error: null,
        lastCheckedAt: new Date().toISOString(),
      });
      return { success: false, error: disabledReason };
    }
    try {
      const result = await autoUpdater.checkForUpdates();
      return { success: true, updateInfo: result?.updateInfo || null };
    } catch (error) {
      emitError(error);
      return { success: false, error: error.message };
    }
  }

  async function downloadUpdate() {
    if (disabledReason) {
      emitState({ error: null });
      return { success: false, error: disabledReason };
    }
    try {
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (error) {
      emitError(error);
      return { success: false, error: error.message };
    }
  }

  async function quitAndInstall() {
    if (disabledReason) return { success: false, error: disabledReason };
    try {
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
      return { success: true };
    } catch (error) {
      emitError(error);
      return { success: false, error: error.message };
    }
  }

  async function promptToInstallIfReady() {
    if (!lastState.downloaded) return { success: false, error: 'update-not-downloaded' };
    const mainWindow = typeof getMainWindow === 'function' ? getMainWindow() : null;
    const buttons = ['Instalar y reiniciar', 'Más tarde'];
    const detailParts = [];
    if (lastState.updateInfo?.version) detailParts.push(`Versión ${lastState.updateInfo.version}`);
    if (lastState.updateInfo?.releaseNotes) detailParts.push(lastState.updateInfo.releaseNotes);
    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      buttons,
      defaultId: 0,
      cancelId: 1,
      title: `${appName} listo para actualizar`,
      message: 'La actualización se ha descargado y está lista para instalarse.',
      detail: detailParts.join('\n\n'),
      noLink: true,
    });
    if (choice.response === 0) {
      return quitAndInstall();
    }
    return { success: true, deferred: true };
  }

  function getState() {
    return {
      ...lastState,
      currentVersion: app.getVersion(),
      channel: app.isPackaged ? 'stable' : 'development',
    };
  }

  return {
    getState,
    checkForUpdates,
    downloadUpdate,
    quitAndInstall,
    promptToInstallIfReady,
  };
}

module.exports = {
  createAutoUpdateManager,
};