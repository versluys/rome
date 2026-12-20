// A minimal PNG reader for the pipeline's 16-bit greyscale heightmap. A browser canvas decodes PNGs
// to 8 bits per channel, which would keep only the high byte (256 m steps), so the heights are read
// from the file's own bytes instead. Inflating uses the platform's DecompressionStream (all current
// browsers and Node 18+), so this needs no dependency. Only what the heightmap uses is supported:
// greyscale (colour type 0), 8 or 16 bits, no interlacing.

export interface GreyImage {
  width: number;
  height: number;
  bitDepth: 8 | 16;
  /** Row-major samples, north-west first. */
  data: Uint16Array;
}

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function decodeGreyPng(buf: ArrayBuffer): Promise<GreyImage> {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  for (let i = 0; i < 8; i++) if (u8[i] !== SIGNATURE[i]) throw new Error('png: not a PNG file');
  let width = 0, height = 0, bitDepth = 0;
  const idat: Uint8Array[] = [];
  let off = 8;
  while (off + 8 <= u8.length) {
    const len = dv.getUint32(off);
    const type = String.fromCharCode(u8[off + 4]!, u8[off + 5]!, u8[off + 6]!, u8[off + 7]!);
    const body = u8.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = dv.getUint32(off + 8); height = dv.getUint32(off + 12);
      bitDepth = body[8]!;
      const colorType = body[9]!, interlace = body[12]!;
      if (colorType !== 0 || (bitDepth !== 8 && bitDepth !== 16) || interlace !== 0) {
        throw new Error(`png: unsupported format (colour type ${colorType}, depth ${bitDepth}, interlace ${interlace})`);
      }
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (!width || !idat.length) throw new Error('png: missing IHDR or IDAT');
  let total = 0;
  for (const c of idat) total += c.length;
  const z = new Uint8Array(total);
  total = 0;
  for (const c of idat) { z.set(c, total); total += c.length; }
  const raw = await inflate(z);

  const bpp = bitDepth / 8; // bytes per pixel
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) throw new Error('png: image data too short');
  const cur = new Uint8Array(stride), prev = new Uint8Array(stride);
  const data = new Uint16Array(width * height);
  for (let y = 0; y < height; y++) {
    const base = y * (stride + 1), filter = raw[base]!;
    for (let i = 0; i < stride; i++) {
      const x = raw[base + 1 + i]!;
      const a = i >= bpp ? cur[i - bpp]! : 0, b = prev[i]!, c = i >= bpp ? prev[i - bpp]! : 0;
      let v: number;
      switch (filter) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: {
          const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`png: bad filter ${filter} on row ${y}`);
      }
      cur[i] = v & 0xff;
    }
    const row = y * width;
    if (bpp === 2) for (let i = 0; i < width; i++) data[row + i] = (cur[2 * i]! << 8) | cur[2 * i + 1]!;
    else for (let i = 0; i < width; i++) data[row + i] = cur[i]!;
    prev.set(cur);
  }
  return { width, height, bitDepth: bitDepth as 8 | 16, data };
}
