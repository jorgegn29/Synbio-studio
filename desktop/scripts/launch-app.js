/**
 * npm start → abre SynBio Studio en una ventana visible.
 *
 * electron.exe es un binario GUI: no crea consola. `windowsHide` SÍ oculta
 * la ventana de la app en Windows, así que aquí va siempre a false.
 * El proceso queda en primer plano en esta terminal (como cualquier IDE).
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const appDir = path.resolve(__dirname, '..');
const extraArgs = process.argv.slice(2).filter((arg) => arg !== '--detached');
const electronExe = path.join(appDir, 'node_modules', 'electron', 'dist',
  process.platform === 'win32' ? 'electron.exe' : 'electron');

if (!fs.existsSync(electronExe)) {
  console.error('No se encontró Electron en:');
  console.error('  ' + electronExe);
  console.error('Ejecuta npm install dentro de synbio-studio.');
  process.exit(1);
}

console.log('Abriendo SynBio Studio…');
console.log('  ' + electronExe);

const child = spawn(electronExe, [appDir, ...extraArgs], {
  cwd: appDir,
  env: process.env,
  stdio: 'inherit',
  windowsHide: false,
  shell: false,
});

child.on('error', (err) => {
  console.error('No se pudo abrir SynBio Studio:', err.message);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) process.exit(1);
  process.exit(code == null ? 0 : code);
});
