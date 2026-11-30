const { spawnSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const packageJson = require(path.join(rootDir, 'package.json'));

const appVersion = packageJson.version || '1.0.0';
const sourceDir = path.join(rootDir, 'release', 'win-unpacked');
const outputDir = path.join(rootDir, 'release', 'portable');
const portableName = 'SynBio Studio Portable';
const portableDir = path.join(outputDir, portableName);
const zipPath = path.join(outputDir, `SynBio-Studio-${appVersion}-Windows-x64-Portable.zip`);

function assertFile(filePath, label) {
  if (!fs.existsSync(filePath)) throw new Error(`${label} not found: ${filePath}`);
}

function assertDirectory(dirPath, label) {
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`${label} not found: ${dirPath}`);
  }
}

function listFiles(dirPath) {
  const files = [];
  const stack = [dirPath];

  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(fullPath);
      if (entry.isFile()) files.push(fullPath);
    }
  }

  return files.sort((left, right) => left.localeCompare(right));
}

function relativeFrom(baseDir, filePath) {
  return path.relative(baseDir, filePath).replace(/\\/g, '/');
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toUpperCase();
}

function writePortableMetadata() {
  const launcher = [
    '@echo off',
    'setlocal',
    'set "SYNBIO_PORTABLE=1"',
    'set "SYNBIO_PORTABLE_DIR=%~dp0"',
    'start "" "%~dp0SynBio Studio.exe" %*',
    'endlocal',
    '',
  ].join('\r\n');

  const readme = [
    'SynBio Studio Portable',
    '======================',
    '',
    'No requiere instalacion. Descomprime esta carpeta en un disco local o USB y ejecuta Start SynBio Studio.cmd.',
    '',
    'Incluye:',
    '- Runtime Electron completo.',
    '- Aplicacion SynBio Studio empaquetada en resources/app.asar.',
    '- SynBio LSP en resources/lsp/synbio-lsp.exe.',
    '- Binarios nativos de terminal integrada node-pty.',
    '- Iconos, paneles, motores, dependencias JavaScript y recursos de UI.',
    '',
    'Datos portables:',
    '- Si ejecutas desde esta carpeta, SynBio Studio guarda configuracion, caches y sesiones en Data/.',
    '- Puedes mover la carpeta completa a otro ordenador conservando tus datos.',
    '',
    'Nota:',
    '- No necesita Node.js, Rust, Electron, Inno Setup ni cargo instalados en el ordenador destino.',
    '- Integraciones externas opcionales como Git, Python, Conda, servicios cloud o drivers de hardware se activan si existen en ese ordenador.',
    '',
  ].join('\r\n');

  const manifest = {
    name: 'SynBio Studio Portable',
    version: appVersion,
    builtAt: new Date().toISOString(),
    executable: 'SynBio Studio.exe',
    launcher: 'Start SynBio Studio.cmd',
    portableMarker: 'portable.flag',
    dataDirectory: 'Data',
    lspServer: 'resources/lsp/synbio-lsp.exe',
    appArchive: 'resources/app.asar',
  };

  fs.writeFileSync(path.join(portableDir, 'Start SynBio Studio.cmd'), launcher);
  fs.writeFileSync(path.join(portableDir, 'PORTABLE-README.txt'), readme);
  fs.writeFileSync(path.join(portableDir, 'PORTABLE-MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(portableDir, 'portable.flag'), 'SynBio Studio portable mode\n');
}

function writeChecksums() {
  const checksumPath = path.join(portableDir, 'CHECKSUMS-SHA256.txt');
  const lines = listFiles(portableDir)
    .filter(filePath => filePath !== checksumPath)
    .map(filePath => `${sha256File(filePath)}  ${relativeFrom(portableDir, filePath)}`);
  fs.writeFileSync(checksumPath, `${lines.join('\r\n')}\r\n`);
}

function verifyCopiedSource() {
  const sourceFiles = listFiles(sourceDir).map(filePath => relativeFrom(sourceDir, filePath));
  const missing = sourceFiles.filter(relativePath => !fs.existsSync(path.join(portableDir, relativePath)));
  if (missing.length) {
    throw new Error(`Portable package is missing ${missing.length} files from win-unpacked: ${missing.slice(0, 20).join(', ')}`);
  }
  return sourceFiles.length;
}

function runCompressor() {
  if (fs.existsSync(zipPath)) fs.rmSync(zipPath, { force: true });

  const tarResult = spawnSync('tar.exe', ['-a', '-cf', zipPath, '-C', outputDir, portableName], {
    cwd: rootDir,
    stdio: 'inherit',
    windowsHide: true,
  });

  if (tarResult.status === 0) return;

  const command = [
    'Compress-Archive',
    '-LiteralPath',
    `'${portableDir.replace(/'/g, "''")}'`,
    '-DestinationPath',
    `'${zipPath.replace(/'/g, "''")}'`,
    '-CompressionLevel',
    'Optimal',
    '-Force',
  ].join(' ');
  const powershellResult = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
    cwd: rootDir,
    stdio: 'inherit',
    windowsHide: true,
  });

  if (powershellResult.status !== 0) {
    process.exit(powershellResult.status || tarResult.status || 1);
  }
}

function run() {
  assertDirectory(sourceDir, 'Electron unpacked build');
  assertFile(path.join(sourceDir, 'SynBio Studio.exe'), 'SynBio Studio executable');
  assertFile(path.join(sourceDir, 'resources', 'app.asar'), 'SynBio Studio app.asar');
  assertFile(path.join(sourceDir, 'resources', 'lsp', 'synbio-lsp.exe'), 'SynBio LSP');

  fs.mkdirSync(outputDir, { recursive: true });
  fs.rmSync(portableDir, { recursive: true, force: true });
  fs.cpSync(sourceDir, portableDir, { recursive: true });

  writePortableMetadata();
  const copiedSourceFileCount = verifyCopiedSource();
  writeChecksums();
  runCompressor();
  assertFile(zipPath, 'Portable ZIP');

  const portableFiles = listFiles(portableDir).length;
  const zipSizeMb = (fs.statSync(zipPath).size / 1024 / 1024).toFixed(1);
  const zipHash = sha256File(zipPath);
  console.log(`Copied win-unpacked files: ${copiedSourceFileCount}`);
  console.log(`Portable folder files: ${portableFiles}`);
  console.log(`Created portable ZIP: ${zipPath} (${zipSizeMb} MB)`);
  console.log(`SHA256: ${zipHash}`);
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exit(1);
}