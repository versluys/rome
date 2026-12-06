// Minimal PNG reader and writer for the QA screenshot compare. Owned by the QA agent.
// Handles what headless Chromium writes: 8-bit RGB or RGBA, not interlaced. Anything else throws,
// so a format surprise fails the compare loudly instead of comparing garbage.
// No dependency: package.json belongs to the Lead, and node:zlib does the compression.
import { inflateSync, deflateSync } from 'node:zlib';

export interface Image { width: number; height: number; /** RGBA, 4 bytes per pixel, row by row. */ data: Uint8Array }

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function decodePng(buf: Buffer): Image {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('not a PNG file');
  let p = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0;
  const idat: Buffer[] = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), body = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]!; color = body[9]!; interlace = body[12]!;
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || (color !== 2 && color !== 6) || interlace !== 0) {
    throw new Error(`unsupported PNG: bit depth ${depth}, color type ${color}, interlace ${interlace}`);
  }
  const bpp = color === 6 ? 4 : 3, stride = width * bpp, raw = inflateSync(Buffer.concat(idat));
  if (raw.length < height * (stride + 1)) throw new Error('PNG data is shorter than its header says');
  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)]!, src = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x]!, a = x >= bpp ? px[o + x - bpp]! : 0, b = y > 0 ? px[o - stride + x]! : 0, c = x >= bpp && y > 0 ? px[o - stride + x - bpp]! : 0;
      let r: number;
      switch (f) {
        case 0: r = v; break;
        case 1: r = v + a; break;
        case 2: r = v + b; break;
        case 3: r = v + ((a + b) >> 1); break;
        case 4: { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
        default: throw new Error(`bad PNG filter ${f} on row ${y}`);
      }
      px[o + x] = r & 255;
    }
  }
  if (bpp === 4) return { width, height, data: px };
  const data = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; i < px.length; i += 3, j += 4) { data[j] = px[i]!; data[j + 1] = px[i + 1]!; data[j + 2] = px[i + 2]!; data[j + 3] = 255; }
  return { width, height, data };
}

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(b: Buffer): number { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, body: Buffer): Buffer {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
  len.writeUInt32BE(body.length); crc.writeUInt32BE(crc32(tb));
  return Buffer.concat([len, tb, crc]);
}

export function encodePng(img: Image): Buffer {
  const { width, height, data } = img, stride = width * 4, raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export interface PixelDiff {
  /** Pixels where any channel differs at all. */ anyChanged: number;
  /** Pixels where some channel differs by more than the threshold. These count toward pass or fail. */ changed: number;
  /** Largest single-channel difference, 0 to 255. */ maxDelta: number;
  total: number;
  /** Changed pixels in red over a faded copy of the baseline. */ image: Image;
}

/** Pixel-by-pixel difference of two images of the same size. */
export function diffImages(a: Image, b: Image, threshold: number): PixelDiff {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`size differs: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  const n = a.width * a.height, out = new Uint8Array(n * 4);
  let anyChanged = 0, changed = 0, maxDelta = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = Math.max(Math.abs(a.data[o]! - b.data[o]!), Math.abs(a.data[o + 1]! - b.data[o + 1]!), Math.abs(a.data[o + 2]! - b.data[o + 2]!), Math.abs(a.data[o + 3]! - b.data[o + 3]!));
    if (d > maxDelta) maxDelta = d;
    if (d > 0) anyChanged++;
    if (d > threshold) { changed++; out[o] = 255; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 255; }
    else if (d > 0) { out[o] = 255; out[o + 1] = 200; out[o + 2] = 0; out[o + 3] = 255; }
    else { const g = (a.data[o]! + a.data[o + 1]! + a.data[o + 2]!) / 3 * 0.35 + 166; out[o] = out[o + 1] = out[o + 2] = g; out[o + 3] = 255; }
  }
  return { anyChanged, changed, maxDelta, total: n, image: { width: a.width, height: a.height, data: out } };
}
