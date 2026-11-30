/**
 * Download the ProteinMPNN vanilla weights the desktop app asks for.
 * The v1.1.0 installer shipped this file (6,681,301 bytes). It is not
 * committed. The bytes are the upstream checkpoint at the revision pinned
 * in src/main/protein-design.js.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REVISION = '8907e6671bfbfc92303b5f79c4b5e6ce47cdef57';
const SHA256 = 'c9cb4a671d79604111231f8dbfc7c590e06f1197453b7a6854ac6661a642f5bd';
const URL = `https://github.com/dauparas/ProteinMPNN/raw/${REVISION}/vanilla_model_weights/v_48_020.pt`;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const destDir = path.join(root, 'src', 'vendor', 'proteinmpnn', 'vanilla_model_weights');
const dest = path.join(destDir, 'v_48_020.pt');

const response = await fetch(URL);
if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${URL}`);
const bytes = Buffer.from(await response.arrayBuffer());
const digest = createHash('sha256').update(bytes).digest('hex');
if (digest !== SHA256) throw new Error(`SHA-256 ${digest} does not match the v1.1.0 installer weights`);
mkdirSync(destDir, { recursive: true });
writeFileSync(dest, bytes);
console.log(`Wrote ${dest} (${bytes.length} bytes)`);
