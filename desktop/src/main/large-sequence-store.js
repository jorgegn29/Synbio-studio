const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

const STORE_MAGIC = 'SBSQ';
const INDEX_MAGIC = 'SBSI';
const VERSION = 1;
const STORE_HEADER_SIZE = 24;
const INDEX_HEADER_SIZE = 20;
const CHUNK_SIZE = 65536;
const KMER_SIZE = 8;
const KMER_CARDINALITY = 4 ** KMER_SIZE;
const BASE_TO_BITS = { A: 0, C: 1, G: 2, T: 3 };

function normalizeQuery(sequence) {
  return String(sequence || '').toUpperCase().replace(/[^ACGTN]/g, '');
}

function inferFormat(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (['.fa', '.fasta', '.fna', '.ffn', '.faa'].includes(ext)) return 'fasta';
  if (['.gb', '.gbk', '.genbank'].includes(ext)) return 'genbank';
  return 'plain';
}

function encodeKmer(sequence, start, k = KMER_SIZE) {
  let key = 0;
  for (let i = 0; i < k; i += 1) {
    const bits = BASE_TO_BITS[sequence[start + i]];
    if (bits === undefined) return -1;
    key = (key << 2) | bits;
  }
  return key >>> 0;
}

async function parseSequenceFile(filePath) {
  const format = inferFormat(filePath);
  const input = fs.createReadStream(filePath, { encoding: 'utf8' });
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  const chunks = [];
  let header = '';
  let inOrigin = format !== 'genbank';

  for await (const rawLine of rl) {
    const line = rawLine.trim();
    if (!line) continue;

    if (format === 'fasta') {
      if (line.startsWith('>')) {
        if (!header) header = line.slice(1).trim();
        continue;
      }
      chunks.push(line.replace(/[^A-Za-z]/g, '').toUpperCase());
      continue;
    }

    if (format === 'genbank') {
      if (!header && rawLine.startsWith('DEFINITION')) {
        header = rawLine.replace(/^DEFINITION\s+/, '').trim();
      }
      if (/^ORIGIN\b/i.test(line)) {
        inOrigin = true;
        continue;
      }
      if (!inOrigin) continue;
      if (line === '//') break;
      chunks.push(line.replace(/[^A-Za-z]/g, '').toUpperCase());
      continue;
    }

    if (!header) header = path.basename(filePath);
    chunks.push(line.replace(/[^A-Za-z]/g, '').toUpperCase());
  }

  const sequence = chunks.join('').replace(/[^ACGTN]/g, 'N');
  return {
    format,
    header: header || path.basename(filePath),
    sequence,
    length: sequence.length,
  };
}

function buildCacheKey(filePath, stat) {
  return crypto
    .createHash('sha1')
    .update(`${filePath}|${stat.size}|${stat.mtimeMs}`)
    .digest('hex');
}

function writeStoreFile(storePath, sequence) {
  const header = Buffer.alloc(STORE_HEADER_SIZE);
  header.write(STORE_MAGIC, 0, 'ascii');
  header.writeUInt32LE(VERSION, 4);
  header.writeBigUInt64LE(BigInt(sequence.length), 8);
  header.writeUInt32LE(CHUNK_SIZE, 16);
  header.writeUInt32LE(KMER_SIZE, 20);
  const body = Buffer.from(sequence, 'ascii');
  fs.writeFileSync(storePath, Buffer.concat([header, body]));
}

function writeIndexFile(indexPath, sequence) {
  const counts = new Uint32Array(KMER_CARDINALITY);
  const last = sequence.length - KMER_SIZE;

  for (let pos = 0; pos <= last; pos += 1) {
    const key = encodeKmer(sequence, pos);
    if (key >= 0) counts[key] += 1;
  }

  const offsets = new Uint32Array(KMER_CARDINALITY + 1);
  for (let key = 0; key < KMER_CARDINALITY; key += 1) {
    offsets[key + 1] = offsets[key] + counts[key];
  }

  const totalPositions = offsets[KMER_CARDINALITY];
  const cursors = offsets.slice(0, KMER_CARDINALITY);
  const positions = new Uint32Array(totalPositions);

  for (let pos = 0; pos <= last; pos += 1) {
    const key = encodeKmer(sequence, pos);
    if (key < 0) continue;
    positions[cursors[key]] = pos;
    cursors[key] += 1;
  }

  const header = Buffer.alloc(INDEX_HEADER_SIZE);
  header.write(INDEX_MAGIC, 0, 'ascii');
  header.writeUInt32LE(VERSION, 4);
  header.writeUInt32LE(KMER_SIZE, 8);
  header.writeUInt32LE(sequence.length, 12);
  header.writeUInt32LE(totalPositions, 16);

  const offsetsBuf = Buffer.from(offsets.buffer);
  const positionsBuf = Buffer.from(positions.buffer);
  fs.writeFileSync(indexPath, Buffer.concat([header, offsetsBuf, positionsBuf]));
}

function createLargeSequenceStore({ cacheRoot, secretsManager = null }) {
  const memoryCache = new Map();

  function encryptionActive() {
    try { return Boolean(secretsManager && secretsManager.isReady() && !secretsManager.isLocked()); }
    catch (_) { return false; }
  }

  // Metadata files include absolute file paths and biological headers — PII.
  // We encrypt them at rest. The derived binary blobs (.sbseq, .sbseqi) are
  // regenerable from the user's original source files and stay raw to keep
  // the zero-copy Uint32Array views fast.
  async function readMeta(metaPath) {
    const encPath = `${metaPath}.enc`;
    if (fs.existsSync(encPath)) {
      if (!secretsManager) throw new Error('Vault no disponible para descifrar metadatos de secuencia.');
      const buf = await fsp.readFile(encPath);
      return secretsManager.decryptJson(buf, { audit: 'large-sequence:meta-read' });
    }
    return JSON.parse(await fsp.readFile(metaPath, 'utf8'));
  }

  async function writeMeta(metaPath, meta) {
    if (encryptionActive()) {
      const envelope = secretsManager.encryptJson(meta, { audit: 'large-sequence:meta-write' });
      const encPath = `${metaPath}.enc`;
      const tmp = `${encPath}.tmp-${process.pid}`;
      await fsp.writeFile(tmp, envelope, { mode: 0o600 });
      try { await fsp.chmod(tmp, 0o600); } catch (_) {}
      await fsp.rename(tmp, encPath);
      if (fs.existsSync(metaPath)) { try { await fsp.unlink(metaPath); } catch (_) {} }
    } else {
      await fsp.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    }
  }

  async function ensureCacheDir() {
    await fsp.mkdir(cacheRoot, { recursive: true });
  }

  function cachePaths(cacheKey) {
    return {
      metaPath: path.join(cacheRoot, `${cacheKey}.json`),
      storePath: path.join(cacheRoot, `${cacheKey}.sbseq`),
      indexPath: path.join(cacheRoot, `${cacheKey}.sbseqi`),
    };
  }

  async function inspect(filePath) {
    const stat = await fsp.stat(filePath);
    const cacheKey = buildCacheKey(filePath, stat);
    const { metaPath } = cachePaths(cacheKey);

    try {
      const meta = await readMeta(metaPath);
      return { success: true, ...meta, cached: true };
    } catch (_) {
      const parsed = await parseSequenceFile(filePath);
      return {
        success: true,
        filePath,
        cacheKey,
        format: parsed.format,
        header: parsed.header,
        sequenceLength: parsed.length,
        lineBases: 80,
        chunkSize: CHUNK_SIZE,
        kmerSize: KMER_SIZE,
        cached: false,
        mtimeMs: stat.mtimeMs,
        fileSize: stat.size,
      };
    }
  }

  async function ensureIndexed(filePath) {
    await ensureCacheDir();
    const stat = await fsp.stat(filePath);
    const cacheKey = buildCacheKey(filePath, stat);
    const paths = cachePaths(cacheKey);

    try {
      const meta = await readMeta(paths.metaPath);
      return { success: true, ...meta, cached: true };
    } catch (_) {
      const parsed = await parseSequenceFile(filePath);
      if (!parsed.length) {
        throw new Error('No se detecto ninguna secuencia nucleotidica indexable en el archivo.');
      }

      writeStoreFile(paths.storePath, parsed.sequence);
      writeIndexFile(paths.indexPath, parsed.sequence);

      const meta = {
        filePath,
        cacheKey,
        format: parsed.format,
        header: parsed.header,
        sequenceLength: parsed.length,
        lineBases: 80,
        chunkSize: CHUNK_SIZE,
        kmerSize: KMER_SIZE,
        mtimeMs: stat.mtimeMs,
        fileSize: stat.size,
        storePath: paths.storePath,
        indexPath: paths.indexPath,
        createdAt: new Date().toISOString(),
      };
      await writeMeta(paths.metaPath, meta);
      memoryCache.delete(cacheKey);
      return { success: true, ...meta, cached: false };
    }
  }

  async function loadCache(meta) {
    if (memoryCache.has(meta.cacheKey)) return memoryCache.get(meta.cacheKey);
    const storeBuffer = await fsp.readFile(meta.storePath);
    const indexBuffer = await fsp.readFile(meta.indexPath);

    if (storeBuffer.toString('ascii', 0, 4) !== STORE_MAGIC) {
      throw new Error('Store de secuencia invalido.');
    }
    if (indexBuffer.toString('ascii', 0, 4) !== INDEX_MAGIC) {
      throw new Error('Indice de secuencia invalido.');
    }

    const offsetsByteStart = INDEX_HEADER_SIZE;
    const offsetsByteEnd = offsetsByteStart + (KMER_CARDINALITY + 1) * 4;
    const offsets = new Uint32Array(indexBuffer.buffer, indexBuffer.byteOffset + offsetsByteStart, KMER_CARDINALITY + 1);
    const positions = new Uint32Array(indexBuffer.buffer, indexBuffer.byteOffset + offsetsByteEnd, (indexBuffer.length - offsetsByteEnd) / 4);
    const sequenceBytes = storeBuffer.subarray(STORE_HEADER_SIZE);

    const loaded = { offsets, positions, sequenceBytes };
    memoryCache.set(meta.cacheKey, loaded);
    return loaded;
  }

  async function getWindow(filePath, start, length) {
    const meta = await ensureIndexed(filePath);
    const { sequenceBytes } = await loadCache(meta);
    const safeStart = Math.max(0, Number(start) || 0);
    const safeLength = Math.max(1, Number(length) || CHUNK_SIZE);
    const safeEnd = Math.min(sequenceBytes.length, safeStart + safeLength);
    return {
      success: true,
      start: safeStart,
      end: safeEnd,
      sequence: Buffer.from(sequenceBytes.subarray(safeStart, safeEnd)).toString('ascii'),
      sequenceLength: meta.sequenceLength,
      lineBases: meta.lineBases,
      header: meta.header,
      format: meta.format,
    };
  }

  async function getWindowShared(filePath, start, length) {
    const meta = await ensureIndexed(filePath);
    const { sequenceBytes } = await loadCache(meta);
    const safeStart = Math.max(0, Number(start) || 0);
    const safeLength = Math.max(1, Number(length) || CHUNK_SIZE);
    const safeEnd = Math.min(sequenceBytes.length, safeStart + safeLength);
    const chunk = sequenceBytes.subarray(safeStart, safeEnd);
    const useShared = typeof SharedArrayBuffer === 'function';
    const buffer = useShared ? new SharedArrayBuffer(chunk.length) : new ArrayBuffer(chunk.length);

    new Uint8Array(buffer).set(chunk);

    return {
      success: true,
      start: safeStart,
      end: safeEnd,
      buffer,
      byteLength: chunk.length,
      sequenceLength: meta.sequenceLength,
      lineBases: meta.lineBases,
      header: meta.header,
      format: meta.format,
      transport: useShared ? 'shared-array-buffer' : 'array-buffer',
    };
  }

  function makePreview(sequenceBytes, pos, queryLength) {
    const previewStart = Math.max(0, pos - 24);
    const previewEnd = Math.min(sequenceBytes.length, pos + queryLength + 24);
    return {
      position: pos,
      previewStart,
      previewEnd,
      preview: Buffer.from(sequenceBytes.subarray(previewStart, previewEnd)).toString('ascii'),
    };
  }

  async function search(filePath, rawQuery, maxResults = 200) {
    const query = normalizeQuery(rawQuery);
    if (!query) return { success: true, query: '', total: 0, matches: [] };

    const meta = await ensureIndexed(filePath);
    const { offsets, positions, sequenceBytes } = await loadCache(meta);
    const limit = Math.max(1, Math.min(5000, Number(maxResults) || 200));
    const matches = [];
    const seen = new Set();

    if (query.length < KMER_SIZE) {
      const haystack = Buffer.from(sequenceBytes).toString('ascii');
      let cursor = 0;
      while (matches.length < limit) {
        const idx = haystack.indexOf(query, cursor);
        if (idx < 0) break;
        matches.push(makePreview(sequenceBytes, idx, query.length));
        cursor = idx + 1;
      }
      return { success: true, query, total: matches.length, matches };
    }

    const seed = query.slice(0, KMER_SIZE);
    const key = encodeKmer(seed, 0);
    if (key < 0) return { success: true, query, total: 0, matches: [] };

    const startOffset = offsets[key];
    const endOffset = offsets[key + 1];
    for (let idx = startOffset; idx < endOffset && matches.length < limit; idx += 1) {
      const pos = positions[idx];
      if (seen.has(pos)) continue;
      const candidate = Buffer.from(sequenceBytes.subarray(pos, pos + query.length)).toString('ascii');
      if (candidate === query) {
        seen.add(pos);
        matches.push(makePreview(sequenceBytes, pos, query.length));
      }
    }

    return {
      success: true,
      query,
      total: matches.length,
      matches,
    };
  }

  return {
    inspect,
    ensureIndexed,
    getWindow,
    getWindowShared,
    search,
  };
}

module.exports = {
  createLargeSequenceStore,
};
