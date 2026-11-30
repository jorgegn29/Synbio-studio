const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const rootDir = path.resolve(__dirname, '..');
const buildDir = path.join(rootDir, 'build');
const iconPath = path.join(buildDir, 'icon.ico');
const pngPath = path.join(buildDir, 'icon.png');
const sizes = [16, 24, 32, 48, 64, 128, 256];

function clamp(value, min = 0, max = 255) {
  return Math.max(min, Math.min(max, value));
}

function roundedRectAlpha(x, y, size, radius) {
  const half = size / 2;
  const px = Math.abs(x - half + 0.5) - (half - radius);
  const py = Math.abs(y - half + 0.5) - (half - radius);
  const outside = Math.hypot(Math.max(px, 0), Math.max(py, 0)) + Math.min(Math.max(px, py), 0) - radius;
  return clamp(1 - outside, 0, 1);
}

function blendPixel(pixels, size, x, y, color, alpha) {
  if (x < 0 || y < 0 || x >= size || y >= size || alpha <= 0) return;
  const offset = (Math.floor(y) * size + Math.floor(x)) * 4;
  const sourceAlpha = clamp(alpha * color[3], 0, 255) / 255;
  const targetAlpha = pixels[offset + 3] / 255;
  const outAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);
  if (outAlpha <= 0) return;

  pixels[offset] = clamp(((color[0] * sourceAlpha) + (pixels[offset] * targetAlpha * (1 - sourceAlpha))) / outAlpha);
  pixels[offset + 1] = clamp(((color[1] * sourceAlpha) + (pixels[offset + 1] * targetAlpha * (1 - sourceAlpha))) / outAlpha);
  pixels[offset + 2] = clamp(((color[2] * sourceAlpha) + (pixels[offset + 2] * targetAlpha * (1 - sourceAlpha))) / outAlpha);
  pixels[offset + 3] = clamp(outAlpha * 255);
}

function drawCircle(pixels, size, cx, cy, radius, color) {
  const minX = Math.floor(cx - radius - 1);
  const maxX = Math.ceil(cx + radius + 1);
  const minY = Math.floor(cy - radius - 1);
  const maxY = Math.ceil(cy + radius + 1);
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      blendPixel(pixels, size, x, y, color, clamp(radius + 0.75 - distance, 0, 1));
    }
  }
}

function drawLine(pixels, size, x1, y1, x2, y2, radius, color) {
  const minX = Math.floor(Math.min(x1, x2) - radius - 1);
  const maxX = Math.ceil(Math.max(x1, x2) + radius + 1);
  const minY = Math.floor(Math.min(y1, y2) - radius - 1);
  const maxY = Math.ceil(Math.max(y1, y2) + radius + 1);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy || 1;

  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const t = clamp(((x + 0.5 - x1) * dx + (y + 0.5 - y1) * dy) / lengthSq, 0, 1);
      const px = x1 + t * dx;
      const py = y1 + t * dy;
      const distance = Math.hypot(x + 0.5 - px, y + 0.5 - py);
      blendPixel(pixels, size, x, y, color, clamp(radius + 0.75 - distance, 0, 1));
    }
  }
}

function createIconPixels(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const radius = size * 0.18;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const alpha = roundedRectAlpha(x, y, size, radius);
      if (alpha <= 0) continue;

      const nx = x / Math.max(1, size - 1);
      const ny = y / Math.max(1, size - 1);
      const glow = Math.max(0, 1 - Math.hypot(nx - 0.72, ny - 0.24) / 0.8);
      const offset = (y * size + x) * 4;
      pixels[offset] = clamp(8 + 18 * nx + 10 * glow);
      pixels[offset + 1] = clamp(38 + 88 * glow + 44 * (1 - ny));
      pixels[offset + 2] = clamp(52 + 86 * glow + 38 * nx);
      pixels[offset + 3] = clamp(alpha * 255);
    }
  }

  const border = [82, 211, 194, 230];
  drawLine(pixels, size, size * 0.23, size * 0.12, size * 0.77, size * 0.12, size * 0.018, border);
  drawLine(pixels, size, size * 0.88, size * 0.23, size * 0.88, size * 0.77, size * 0.018, border);
  drawLine(pixels, size, size * 0.77, size * 0.88, size * 0.23, size * 0.88, size * 0.018, border);
  drawLine(pixels, size, size * 0.12, size * 0.77, size * 0.12, size * 0.23, size * 0.018, border);

  const pointsA = [];
  const pointsB = [];
  const strandA = [115, 239, 214, 255];
  const strandB = [61, 167, 255, 245];
  const rung = [214, 248, 244, 178];
  const turns = 1.45;
  const steps = Math.max(24, Math.floor(size * 0.9));

  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const y = size * (0.2 + 0.6 * t);
    const phase = t * Math.PI * 2 * turns;
    const amplitude = size * 0.18;
    const center = size * 0.5;
    pointsA.push([center + Math.sin(phase) * amplitude, y]);
    pointsB.push([center + Math.sin(phase + Math.PI) * amplitude, y]);
  }

  for (let index = 1; index < pointsA.length; index += 1) {
    drawLine(pixels, size, pointsA[index - 1][0], pointsA[index - 1][1], pointsA[index][0], pointsA[index][1], Math.max(1.1, size * 0.026), strandA);
    drawLine(pixels, size, pointsB[index - 1][0], pointsB[index - 1][1], pointsB[index][0], pointsB[index][1], Math.max(1.0, size * 0.022), strandB);
  }

  for (let index = 4; index < pointsA.length; index += Math.max(4, Math.floor(steps / 7))) {
    drawLine(pixels, size, pointsA[index][0], pointsA[index][1], pointsB[index][0], pointsB[index][1], Math.max(0.7, size * 0.012), rung);
  }

  for (let index = 3; index < pointsA.length; index += Math.max(6, Math.floor(steps / 5))) {
    drawCircle(pixels, size, pointsA[index][0], pointsA[index][1], Math.max(1.2, size * 0.045), [188, 255, 226, 250]);
    drawCircle(pixels, size, pointsB[index][0], pointsB[index][1], Math.max(1.0, size * 0.036), [92, 196, 255, 230]);
  }

  drawCircle(pixels, size, size * 0.73, size * 0.27, Math.max(1.6, size * 0.055), [255, 255, 255, 210]);
  drawCircle(pixels, size, size * 0.27, size * 0.73, Math.max(1.2, size * 0.036), [95, 255, 183, 210]);

  return pixels;
}

function createIcoImage(pixels, size) {
  const header = Buffer.alloc(40);
  const xor = Buffer.alloc(size * size * 4);
  const maskStride = Math.ceil(size / 32) * 4;
  const andMask = Buffer.alloc(maskStride * size);

  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(xor.length + andMask.length, 20);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const source = ((size - 1 - y) * size + x) * 4;
      const target = (y * size + x) * 4;
      xor[target] = pixels[source + 2];
      xor[target + 1] = pixels[source + 1];
      xor[target + 2] = pixels[source];
      xor[target + 3] = pixels[source + 3];
    }
  }

  return Buffer.concat([header, xor, andMask]);
}

function writeIco(images, filePath) {
  const directory = Buffer.alloc(6 + images.length * 16);
  let offset = directory.length;
  directory.writeUInt16LE(0, 0);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(images.length, 4);

  images.forEach((image, index) => {
    const entry = 6 + index * 16;
    directory[entry] = image.size === 256 ? 0 : image.size;
    directory[entry + 1] = image.size === 256 ? 0 : image.size;
    directory[entry + 2] = 0;
    directory[entry + 3] = 0;
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(image.data.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += image.data.length;
  });

  fs.writeFileSync(filePath, Buffer.concat([directory, ...images.map(image => image.data)]));
}

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  const crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function writePng(pixels, size, filePath) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;

  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    pixels.copy(raw, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const png = Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(filePath, png);
}

fs.mkdirSync(buildDir, { recursive: true });
const images = sizes.map(size => ({ size, pixels: createIconPixels(size) }));
writeIco(images.map(image => ({ size: image.size, data: createIcoImage(image.pixels, image.size) })), iconPath);
writePng(images.find(image => image.size === 256).pixels, 256, pngPath);
console.log(`Generated ${iconPath}`);
console.log(`Generated ${pngPath}`);