const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const studioRoot = path.resolve(__dirname, '..');
const workspaceRoot = path.resolve(studioRoot, '..');
const engineRoot = path.join(workspaceRoot, 'python-engine');
const serverEntry = path.join(engineRoot, 'server.py');
const distRoot = path.join(studioRoot, 'build', 'python-engine-dist');
const workRoot = path.join(studioRoot, 'build', 'python-engine-work');
const specRoot = path.join(studioRoot, 'build', 'python-engine-spec');
const outputDir = path.join(distRoot, 'synbio-engine');
const outputExe = path.join(outputDir, process.platform === 'win32' ? 'synbio-engine.exe' : 'synbio-engine');
const dataSeparator = process.platform === 'win32' ? ';' : ':';

function fail(message) {
  console.error(`[python-engine-build] ${message}`);
  process.exit(1);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: engineRoot,
    stdio: 'inherit',
    ...options,
  });

  if (result.error) {
    throw result.error;
  }

  if (typeof result.status === 'number' && result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with code ${result.status}`);
  }
}

function canRun(command, args) {
  const result = spawnSync(command, args, {
    cwd: engineRoot,
    stdio: 'ignore',
  });
  return !result.error && result.status === 0;
}

function resolvePythonLauncher() {
  const candidates = [
    process.env.SYNBIO_PYTHON_EXE ? { command: process.env.SYNBIO_PYTHON_EXE, argsPrefix: [] } : null,
    { command: path.join(workspaceRoot, '.venv', 'Scripts', 'python.exe'), argsPrefix: [] },
    { command: path.join(engineRoot, '.venv', 'Scripts', 'python.exe'), argsPrefix: [] },
    { command: path.join(workspaceRoot, '.venv', 'bin', 'python'), argsPrefix: [] },
    { command: path.join(engineRoot, '.venv', 'bin', 'python'), argsPrefix: [] },
    { command: 'python3', argsPrefix: [] },
    { command: 'python', argsPrefix: [] },
    { command: 'py', argsPrefix: ['-3'] },
  ].filter(Boolean);

  for (const candidate of candidates) {
    const isFileCandidate = candidate.command.includes(path.sep);
    if (isFileCandidate && !fs.existsSync(candidate.command)) {
      continue;
    }

    if (canRun(candidate.command, [...candidate.argsPrefix, '--version'])) {
      return candidate;
    }
  }

  return null;
}

function ensurePyInstaller(pythonLauncher) {
  const args = [...pythonLauncher.argsPrefix, '-m', 'PyInstaller', '--version'];
  if (canRun(pythonLauncher.command, args)) {
    return;
  }

  fail(
    `PyInstaller no está disponible en ${pythonLauncher.command}. `
    + `Instálalo en el entorno de build con: ${pythonLauncher.command} ${pythonLauncher.argsPrefix.join(' ')} -m pip install pyinstaller`
  );
}

function recreateDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
  fs.mkdirSync(dirPath, { recursive: true });
}

if (!fs.existsSync(serverEntry)) {
  fail(`No se encontró el entrypoint del backend: ${serverEntry}`);
}

const serverBytes = fs.statSync(serverEntry).size;
if (serverBytes < 1000) {
  fail(`server.py está vacío o truncado (${serverBytes} bytes). No se puede empaquetar el motor Python.`);
}

const pythonLauncher = resolvePythonLauncher();
if (!pythonLauncher) {
  fail('No se encontró un intérprete de Python válido para empaquetar python-engine.');
}

ensurePyInstaller(pythonLauncher);
recreateDir(distRoot);
recreateDir(workRoot);
recreateDir(specRoot);

const pyInstallerArgs = [
  ...pythonLauncher.argsPrefix,
  '-m',
  'PyInstaller',
  '--noconfirm',
  '--clean',
  '--onedir',
  '--name',
  'synbio-engine',
  '--distpath',
  distRoot,
  '--workpath',
  workRoot,
  '--specpath',
  specRoot,
  '--add-data',
  `${path.join(engineRoot, 'data')}${dataSeparator}data`,
  '--add-data',
  `${path.join(engineRoot, 'models')}${dataSeparator}models`,
  '--hidden-import',
  'uvicorn.logging',
  '--hidden-import',
  'uvicorn.loops.auto',
  '--hidden-import',
  'uvicorn.protocols.http.auto',
  '--hidden-import',
  'uvicorn.protocols.websockets.auto',
  '--hidden-import',
  'uvicorn.lifespan.on',
  '--hidden-import',
  'httpx',
  '--hidden-import',
  'httpcore',
  '--hidden-import',
  'sklearn.utils._typedefs',
  '--hidden-import',
  'sklearn.neighbors._partition_nodes',
  '--collect-data',
  'Bio',
  '--collect-data',
  'cobra',
  '--collect-data',
  'gillespy2',
  '--collect-data',
  'onnxruntime',
  '--exclude-module',
  'tensorflow',
  '--exclude-module',
  'keras',
  serverEntry,
];

console.log(`[python-engine-build] Python: ${pythonLauncher.command} ${pythonLauncher.argsPrefix.join(' ')}`.trim());
console.log('[python-engine-build] Empaquetando backend Python...');

try {
  run(pythonLauncher.command, pyInstallerArgs);
} catch (error) {
  fail(error.message || String(error));
}

if (!fs.existsSync(outputExe)) {
  fail(`PyInstaller terminó pero no generó el ejecutable esperado: ${outputExe}`);
}

const stats = fs.statSync(outputExe);
console.log(`[python-engine-build] Listo: ${outputExe}`);
console.log(`[python-engine-build] Tamaño EXE: ${(stats.size / (1024 * 1024)).toFixed(1)} MB`);