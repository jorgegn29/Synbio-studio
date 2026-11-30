const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const repoDir = path.resolve(rootDir, '..');
const packageJson = require(path.join(rootDir, 'package.json'));

const appVersion = packageJson.version || '1.0.0';
const versionInfo = appVersion
  .split(/[+-]/)[0]
  .split('.')
  .map(part => Number.parseInt(part, 10))
  .filter(part => Number.isFinite(part) && part >= 0)
  .concat([0, 0, 0, 0])
  .slice(0, 4)
  .join('.');
const sourceDir = path.join(rootDir, 'release', 'win-unpacked');
const outputDir = path.join(rootDir, 'release', 'inno');
const appExe = path.join(sourceDir, 'SynBio Studio.exe');
const iconFile = path.join(rootDir, 'build', 'icon.ico');
const licenseFile = path.join(repoDir, 'LICENSE');
const issFile = path.join(rootDir, 'installer', 'synbio-studio.iss');
const expectedInstaller = path.join(outputDir, `SynBio-Studio-${appVersion}-Windows-x64-Setup.exe`);

function assertFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} not found: ${filePath}`);
  }
}

function assertDirectory(dirPath, label) {
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`${label} not found: ${dirPath}`);
  }
}

function findInnoCompiler() {
  const candidates = [
    process.env.INNO_SETUP_ISCC,
    process.env.ISCC,
    path.join(process.env['ProgramFiles(x86)'] || '', 'Inno Setup 6', 'ISCC.exe'),
    path.join(process.env.ProgramFiles || '', 'Inno Setup 6', 'ISCC.exe'),
    'C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe',
    'C:\\Program Files\\Inno Setup 6\\ISCC.exe',
    path.join(process.env['ProgramFiles(x86)'] || '', 'Inno Setup 5', 'ISCC.exe'),
    path.join(process.env.ProgramFiles || '', 'Inno Setup 5', 'ISCC.exe'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  const whereResult = spawnSync('where', ['ISCC.exe'], { encoding: 'utf8', windowsHide: true });
  if (whereResult.status === 0) {
    const found = whereResult.stdout.split(/\r?\n/).map(line => line.trim()).find(Boolean);
    if (found && fs.existsSync(found)) return found;
  }

  return null;
}

function defineArg(name, value) {
  return `/D${name}=${String(value).replace(/"/g, '')}`;
}

function run() {
  assertDirectory(sourceDir, 'Electron unpacked build');
  assertFile(appExe, 'SynBio Studio executable');
  assertFile(iconFile, 'Windows icon');
  assertFile(licenseFile, 'Repository license');
  assertFile(issFile, 'Inno Setup script');
  fs.mkdirSync(outputDir, { recursive: true });

  const isccPath = findInnoCompiler();
  if (!isccPath) {
    throw new Error('ISCC.exe was not found. Install Inno Setup 6 or set INNO_SETUP_ISCC to the full ISCC.exe path.');
  }

  const args = [
    issFile,
    defineArg('AppVersion', appVersion),
    defineArg('AppVersionInfo', versionInfo),
    defineArg('SourceDir', sourceDir),
    defineArg('OutputDir', outputDir),
    defineArg('IconFile', iconFile),
    defineArg('LicenseFile', licenseFile),
  ];

  console.log(`Using Inno Setup: ${isccPath}`);
  console.log(`Packaging source: ${sourceDir}`);
  const result = spawnSync(isccPath, args, { cwd: rootDir, stdio: 'inherit', windowsHide: true });

  if (result.status !== 0) {
    process.exit(result.status || 1);
  }

  assertFile(expectedInstaller, 'Inno installer');
  const sizeMb = (fs.statSync(expectedInstaller).size / 1024 / 1024).toFixed(1);
  console.log(`Created installer: ${expectedInstaller} (${sizeMb} MB)`);
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}