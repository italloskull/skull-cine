import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BUILD_DIR = path.join(__dirname, '..', 'build');

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter none
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const v0x = cx - ax;
  const v0y = cy - ay;
  const v1x = bx - ax;
  const v1y = by - ay;
  const v2x = px - ax;
  const v2y = py - ay;

  const dot00 = v0x * v0x + v0y * v0y;
  const dot01 = v0x * v1x + v0y * v1y;
  const dot02 = v0x * v2x + v0y * v2y;
  const dot11 = v1x * v1x + v1y * v1y;
  const dot12 = v1x * v2x + v1y * v2y;

  const denom = dot00 * dot11 - dot01 * dot01;
  if (denom === 0) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function roundedRectSdf(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 2; // 2x2 supersampling para bordas suaves
  const invS = 1 / (samples * samples);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) / size;
          const v = (y + (sy + 0.5) / samples) / size;

          const dist = roundedRectSdf(u, v, 0.5, 0.5, 0.44, 0.44, 0.19);
          if (dist > 0) continue;

          // Gradiente roxo Stremio (#5d38f5 -> #a382ff)
          const t = Math.max(0, Math.min(1, u * 0.55 + v * 0.45));
          let r = 93 + (163 - 93) * t;
          let g = 56 + (130 - 56) * t;
          let b = 245 + (255 - 245) * t;

          // Brilho sutil na borda superior
          const sheen = Math.max(0, 1 - v * 2.2) * 0.18;
          r = r + (255 - r) * sheen;
          g = g + (255 - g) * sheen;
          b = b + (255 - b) * sheen;

          // Losango geométrico sutil estilo Stremio
          const diamond = Math.abs(u - 0.5) + Math.abs(v - 0.5);
          if (diamond >= 0.305 && diamond <= 0.345) {
            r = r + (255 - r) * 0.88;
            g = g + (255 - g) * 0.88;
            b = b + (255 - b) * 0.88;
          }

          // Triângulo Play central
          if (pointInTriangle(u, v, 0.42, 0.34, 0.42, 0.66, 0.67, 0.5)) {
            r = 255;
            g = 255;
            b = 255;
          }

          // Leve borda escura para contraste
          if (dist > -0.012) {
            r *= 0.85;
            g *= 0.85;
            b *= 0.92;
          }

          rAcc += r;
          gAcc += g;
          bAcc += b;
          aAcc += 255;
        }
      }

      const idx = (y * size + x) * 4;
      if (aAcc > 0) {
        const w = aAcc / (samples * samples);
        rgba[idx] = Math.round(rAcc / (aAcc / 255));
        rgba[idx + 1] = Math.round(gAcc / (aAcc / 255));
        rgba[idx + 2] = Math.round(bAcc / (aAcc / 255));
        rgba[idx + 3] = Math.round(w);
      }
    }
  }

  return rgba;
}

function buildIco(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type ICO
  header.writeUInt16LE(entries.length, 4);

  const dirBuffers = [];
  const dataBuffers = [];
  let offset = 6 + entries.length * 16;

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // planes
    dir.writeUInt16LE(32, 6); // bpp
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

fs.mkdirSync(BUILD_DIR, { recursive: true });

const sizes = [16, 32, 48, 256];
const entries = sizes.map((size) => ({
  size,
  png: encodePng(size, size, renderIconRgba(size)),
}));

const icon256 = entries[entries.length - 1].png;
const icoBuffer = buildIco(entries);

fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), icon256);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);

console.log(`Ícones gerados em ${BUILD_DIR}: icon.png (${icon256.length} bytes), icon.ico (${icoBuffer.length} bytes)`);
