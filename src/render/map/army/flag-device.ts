// The device of each faction's banner, lifted off Art's shields (src/render/style/hero/textures.ts). No page and no
// Babylon in here, because flag-worker.ts runs it away from the page.
import { shieldEagle, shieldHorse, shieldOrca, shieldSun, type MatTex } from '../../style/hero/textures';
import type { FactionCode } from '../../../shared/hexmap';

/** The part of each shield that holds the device: x0, y0, x1, y1 as shares of the picture, and its height over its width. */
export const DEVICE: Record<FactionCode, { tex: () => MatTex; box: [number, number, number, number]; aspect: number }> = {
  valley: { tex: () => shieldEagle(384, 0.64, 1.09, 59), box: [0.12, 0.13, 0.88, 0.84], aspect: 1.09 / 0.64 },
  cascadia: { tex: () => shieldOrca(384, 0.58, 1.12, 61), box: [0.1, 0.07, 0.92, 0.93], aspect: 1.12 / 0.58 },
  southland: { tex: () => shieldSun(384, 67), box: [0.1, 0.24, 0.9, 0.76], aspect: 1.06 / 0.64 },
  basin: { tex: () => shieldHorse(384, 71), box: [0.16, 0.16, 0.84, 0.84], aspect: 1 },
};

export interface Device { readonly w: number; readonly h: number; readonly data: Uint8ClampedArray }
/** Lift the device off its field: pixels near the field's color go clear. */
export function deviceOf(code: FactionCode): Device {
  const d = DEVICE[code], { size, data } = d.tex().albedo, [x0, y0, x1, y1] = d.box, w = Math.round((x1 - x0) * size), h = Math.round((y1 - y0) * size);
  const img = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  // The field: the commonest color, on a coarse count.
  const seen = new Map<number, number>();
  for (let i = 0; i < size * size; i += 7) { const k = ((data[i * 4]! >> 4) << 8) | ((data[i * 4 + 1]! >> 4) << 4) | (data[i * 4 + 2]! >> 4); seen.set(k, (seen.get(k) ?? 0) + 1); }
  const top = [...seen].sort((a, b) => b[1] - a[1])[0]![0], f = [((top >> 8) & 15) * 16 + 8, ((top >> 4) & 15) * 16 + 8, (top & 15) * 16 + 8];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((Math.round(y0 * size) + y) * size + Math.round(x0 * size) + (w - 1 - x)) * 4, o = (y * w + x) * 4; // shields run right to left
    const r = data[i]!, gr = data[i + 1]!, b = data[i + 2]!, e = Math.hypot(r - f[0]!, gr - f[1]!, b - f[2]!);
    img.data[o] = r; img.data[o + 1] = gr; img.data[o + 2] = b; img.data[o + 3] = Math.max(0, Math.min(255, (e - 34) * 7));
  }
  if (code === 'cascadia') keepLargest(img); // the oval shield also shows its rim and sword cuts
  return { w, h, data: img.data };
}

/** Clear everything but the largest shape in a picture. */
function keepLargest(img: { readonly width: number; readonly height: number; readonly data: Uint8ClampedArray }): void {
  const { width: w, height: h, data: d } = img, id = new Int32Array(w * h), size = [0];
  for (let s = 0; s < id.length; s++) {
    if (id[s] || d[s * 4 + 3]! < 128) continue;
    const me = size.length, todo = [s];
    id[s] = me; size.push(0);
    while (todo.length) {
      const p = todo.pop()!, x = p % w;
      size[me]!++;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < id.length && !id[q] && d[q * 4 + 3]! >= 128) { id[q] = me; todo.push(q); }
    }
  }
  const best = size.indexOf(Math.max(...size)), near = (p: number) => [p, p - 1, p + 1, p - w, p + w].some(q => id[q] === best);
  for (let p = 0; p < id.length; p++) if (!near(p)) d[p * 4 + 3] = 0; // its soft edge stays
}
