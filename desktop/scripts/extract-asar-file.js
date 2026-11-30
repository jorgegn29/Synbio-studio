const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const asar = path.join(__dirname, '..', 'release', 'win-unpacked', 'resources', 'app.asar');
const file = process.argv[2] || 'package.json';
const out = path.join(require('os').tmpdir(), 'synbio-asar-extract', file.replace(/[\\/]/g, '_'));
fs.mkdirSync(path.dirname(out), { recursive: true });
const asarBin = path.join(__dirname, '..', 'node_modules', '@electron', 'asar', 'bin', 'asar.js');
execFileSync(process.execPath, [asarBin, 'extract-file', asar, file, out], { stdio: 'inherit' });
process.stdout.write(fs.readFileSync(out, 'utf8'));
