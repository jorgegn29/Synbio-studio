'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const repoDir = path.resolve(rootDir, '..');
const unpackedDir = path.join(rootDir, 'release', 'win-unpacked');

function plan() {
  const pkg = require(path.join(rootDir, 'package.json'));
  return {
    electron: pkg.devDependencies.electron,
    productName: pkg.productName,
    unpackedDir,
    installer: path.join(rootDir, 'release', 'inno', `SynBio-Studio-${pkg.version}-Windows-x64-Setup.exe`),
    steps: [
      'stage-vendor',
      'generate-windows-icon',
      'download Electron win32-x64 and pack app.asar',
      'copy synbio-lsp.exe and the PyInstaller engine when those builds exist',
      'ISCC through build-inno-installer.js',
    ],
    inno: 'Inno Setup 6, ISCC.exe on PATH or INNO_SETUP_ISCC. The installer step runs on Windows.',
    icon: 'build/icon.ico is the installer icon. The script does not rewrite the exe version resource, which would need rcedit and Wine outside Windows.',
    ci: 'GitHub Actions does not build this installer. The file published for users is the asset on the latest GitHub release.',
  };
}

function runNode(script) {
  const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
    cwd: rootDir,
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(`${script} exited with ${result.status}`);
  }
}

function ignorePackagedPath(filePath) {
  const rel = String(filePath).replace(/\\/g, '/');
  return /^\/(release|build|test)(\/|$)/.test(rel) || rel.includes('vanilla_model_weights');
}

function productionModules() {
  const lock = require(path.join(rootDir, 'package-lock.json'));
  return Object.entries(lock.packages)
    .filter(([key, meta]) => key.startsWith('node_modules/') && !meta.dev)
    .map(([key]) => key);
}

function copyIfPresent(source, destination) {
  if (!fs.existsSync(source)) {
    console.log(`Optional build not present, left out: ${source}`);
    return;
  }
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.cpSync(source, destination, { recursive: true });
  console.log(`Copied ${source} -> ${destination}`);
}

function stageApp(dir) {
  for (const name of ['package.json', 'main.js', 'preload.js', 'release-notes.md']) {
    fs.copyFileSync(path.join(rootDir, name), path.join(dir, name));
  }
  for (const name of ['src', 'mcp-server']) {
    fs.cpSync(path.join(rootDir, name), path.join(dir, name), {
      recursive: true,
      filter: (source) => !ignorePackagedPath(source.slice(rootDir.length)),
    });
  }
  for (const modulePath of productionModules()) {
    const from = path.join(rootDir, modulePath);
    if (!fs.existsSync(from)) continue;
    fs.cpSync(from, path.join(dir, modulePath), { recursive: true, dereference: true });
  }
}

async function packageDir() {
  runNode('stage-vendor.mjs');
  runNode('generate-windows-icon.js');
  const { downloadArtifact } = require('@electron/get');
  const asar = require('@electron/asar');
  // download() always uses the host platform. downloadArtifact is the call that can request win32.
  const zipPath = await downloadArtifact({
    version: plan().electron,
    platform: 'win32',
    arch: 'x64',
    artifactName: 'electron',
  });
  const extracted = fs.mkdtempSync(path.join(os.tmpdir(), 'synbio-electron-'));
  const unzip = spawnSync('unzip', ['-q', zipPath, '-d', extracted], { stdio: 'inherit' });
  if (unzip.status !== 0) throw new Error('unzip failed for the Electron Windows zip');
  const electronExe = path.join(extracted, 'electron.exe');
  if (!fs.existsSync(electronExe)) throw new Error(`Electron zip did not contain electron.exe: ${zipPath}`);
  fs.mkdirSync(path.dirname(unpackedDir), { recursive: true });
  fs.rmSync(unpackedDir, { recursive: true, force: true });
  fs.renameSync(extracted, unpackedDir);
  fs.renameSync(path.join(unpackedDir, 'electron.exe'), path.join(unpackedDir, 'SynBio Studio.exe'));
  fs.rmSync(path.join(unpackedDir, 'resources', 'default_app.asar'), { force: true });

  const appStage = fs.mkdtempSync(path.join(os.tmpdir(), 'synbio-app-'));
  stageApp(appStage);
  await asar.createPackageWithOptions(appStage, path.join(unpackedDir, 'resources', 'app.asar'), {
    unpackDir: 'src/vendor/proteinmpnn',
  });
  fs.rmSync(appStage, { recursive: true, force: true });

  copyIfPresent(
    path.join(repoDir, 'server', 'target', 'release', 'synbio-lsp.exe'),
    path.join(unpackedDir, 'resources', 'lsp', 'synbio-lsp.exe'),
  );
  copyIfPresent(
    path.join(rootDir, 'build', 'python-engine-dist', 'synbio-engine'),
    path.join(unpackedDir, 'resources', 'python-engine'),
  );
  console.log(`Windows directory: ${unpackedDir}`);
}

function findIscc() {
  const candidates = [process.env.INNO_SETUP_ISCC, process.env.ISCC, 'ISCC.exe'].filter(Boolean);
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['/?'], { encoding: 'utf8', windowsHide: true });
    if (!probe.error) return candidate;
  }
  return null;
}

async function main() {
  if (process.argv.includes('--plan')) {
    process.stdout.write(`${JSON.stringify(plan(), null, 2)}\n`);
    return;
  }
  await packageDir();
  if (process.argv.includes('--dir-only')) return;
  if (!findIscc()) {
    throw new Error('The unpacked app is in desktop/release/win-unpacked. The installer step needs Inno Setup 6 (ISCC.exe) on Windows. Set INNO_SETUP_ISCC, then run node scripts/build-inno-installer.js.');
  }
  runNode('build-inno-installer.js');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = { plan, ignorePackagedPath, productionModules };
