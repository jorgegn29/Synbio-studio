/**
 * Copy the third-party browser bundles the renderer loads from src/vendor/.
 * Those files shipped inside the v1.1.0 installer. This tree does not commit
 * them. Run from desktop/ after npm install.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(root, 'src', 'vendor');
mkdirSync(vendor, { recursive: true });

const files = [
  ['node_modules/xterm/lib/xterm.js', 'xterm.js'],
  ['node_modules/xterm/css/xterm.css', 'xterm.css'],
  ['node_modules/xterm-addon-fit/lib/xterm-addon-fit.js', 'xterm-addon-fit.js'],
  ['node_modules/chart.js/dist/chart.umd.js', 'chart.umd.js'],
  ['node_modules/3dmol/build/3Dmol-min.js', '3dmol.min.js'],
];

const missing = [];
for (const [from, to] of files) {
  const source = path.join(root, from);
  if (!existsSync(source)) {
    missing.push(from);
    continue;
  }
  cpSync(source, path.join(vendor, to));
}

const monacoFrom = path.join(root, 'node_modules', 'monaco-editor', 'min');
const monacoTo = path.join(vendor, 'monaco-editor', 'min');
if (existsSync(monacoFrom)) cpSync(monacoFrom, monacoTo, { recursive: true });
else missing.push('node_modules/monaco-editor/min');

const threeOut = path.join(vendor, 'three.min.js');
const threeEntry = path.join(root, 'node_modules', 'three', 'build', 'three.module.js');
const esbuildBin = path.join(root, 'node_modules', 'esbuild', 'bin', 'esbuild');
if (!existsSync(threeEntry) || !existsSync(esbuildBin)) {
  missing.push('node_modules/three/build/three.module.js and esbuild');
} else {
  const bundled = spawnSync(esbuildBin, [
    threeEntry,
    '--bundle',
    '--format=iife',
    '--global-name=THREE',
    '--outfile=' + threeOut,
    '--minify',
  ], { cwd: root, stdio: 'inherit' });
  if (bundled.status !== 0) process.exit(bundled.status || 1);
}

if (missing.length) {
  console.error('Missing packages. From desktop/, run npm ci and then npm run stage-vendor.');
  for (const item of missing) console.error('  ' + item);
  process.exit(1);
}
console.log('Staged vendor bundles under src/vendor/. three.min.js is an IIFE bundle of three/build/three.module.js because three 0.180.0 does not publish three.min.js. They are gitignored.');
