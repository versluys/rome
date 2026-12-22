// The cloth of a map banner (#219), painted on a canvas: the faction's field and trim, and the device
// from its shields. The devices are Art's (src/render/style/hero/textures.ts); only the cloth is made here.
import { FACTION_COLORS as LEAD } from '../../style/palettes';
import { shieldEagle, shieldHorse, shieldOrca, shieldSun, type MatTex } from '../../style/hero/textures';
import type { FactionCode } from '../../../shared/hexmap';

/** Cloth size in metres, on a man of 1.8 m. */
export const CLOTH: Record<FactionCode, { w: number; h: number; tail: number }> = {
  valley: { w: 1.45, h: 1.45, tail: 0 }, cascadia: { w: 1.75, h: 1.4, tail: 0.24 }, southland: { w: 1.45, h: 1.45, tail: 0 }, basin: { w: 1.75, h: 1.4, tail: 0.24 },
};

/** The part of each shield that holds the device: x0, y0, x1, y1 as shares of the picture, and its height over its width. */
const DEVICE: Record<FactionCode, { tex: () => MatTex; box: [number, number, number, number]; aspect: number }> = {
  valley: { tex: () => shieldEagle(384, 0.64, 1.09, 59), box: [0.12, 0.13, 0.88, 0.84], aspect: 1.09 / 0.64 },
  cascadia: { tex: () => shieldOrca(384, 0.58, 1.12, 61), box: [0.1, 0.07, 0.92, 0.93], aspect: 1.12 / 0.58 },
  southland: { tex: () => shieldSun(384, 67), box: [0.1, 0.24, 0.9, 0.76], aspect: 1.06 / 0.64 },
  basin: { tex: () => shieldHorse(384, 71), box: [0.16, 0.16, 0.84, 0.84], aspect: 1 },
};

/** Lift the device off its field: pixels near the field's color go clear. */
function device(code: FactionCode): HTMLCanvasElement {
  const d = DEVICE[code], { size, data } = d.tex().albedo, [x0, y0, x1, y1] = d.box, w = Math.round((x1 - x0) * size), h = Math.round((y1 - y0) * size);
  const c = document.createElement('canvas'), g = c.getContext('2d')!, img = g.createImageData(w, h);
  // The field: the commonest color, on a coarse count.
  const seen = new Map<number, number>();
  for (let i = 0; i < size * size; i += 7) { const k = ((data[i * 4]! >> 4) << 8) | ((data[i * 4 + 1]! >> 4) << 4) | (data[i * 4 + 2]! >> 4); seen.set(k, (seen.get(k) ?? 0) + 1); }
  const top = [...seen].sort((a, b) => b[1] - a[1])[0]![0], f = [((top >> 8) & 15) * 16 + 8, ((top >> 4) & 15) * 16 + 8, (top & 15) * 16 + 8];
  c.width = w; c.height = h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((Math.round(y0 * size) + y) * size + Math.round(x0 * size) + (w - 1 - x)) * 4, o = (y * w + x) * 4; // shields run right to left
    const r = data[i]!, gr = data[i + 1]!, b = data[i + 2]!, e = Math.hypot(r - f[0]!, gr - f[1]!, b - f[2]!);
    img.data[o] = r; img.data[o + 1] = gr; img.data[o + 2] = b; img.data[o + 3] = Math.max(0, Math.min(255, (e - 34) * 7));
  }
  if (code === 'cascadia') keepLargest(img); // the oval shield also shows its rim and sword cuts
  g.putImageData(img, 0, 0);
  return c;
}

/** Clear everything but the largest shape in a picture. */
function keepLargest(img: ImageData): void {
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

export function paintFlag(code: FactionCode, px: number): HTMLCanvasElement {
  const { w, h, tail } = CLOTH[code], c = document.createElement('canvas'), g = c.getContext('2d')!, W = px, H = Math.round((px * h) / w), l = LEAD[code];
  c.width = W; c.height = H;
  g.fillStyle = l.field; g.fillRect(0, 0, W, H);
  const edge = H * 0.085, notch = W * tail;
  const cloth = (m: number) => { // the outline, `m` in from the edge
    const k = tail ? m * 1.5 : 0;
    g.beginPath(); g.moveTo(m, m); g.lineTo(W - m - k, m);
    if (tail) g.lineTo(W - notch - m, H / 2);
    g.lineTo(W - m - k, H - m); g.lineTo(m, H - m); g.closePath();
  };
  g.lineJoin = 'miter';
  cloth(edge / 2); g.lineWidth = edge; g.strokeStyle = l.trim; g.stroke();
  cloth(edge * 1.45); g.lineWidth = H * 0.016; g.strokeStyle = l.ink; g.stroke();
  // the device, standing on the pole side of a swallowtail
  const d = DEVICE[code], room = H - edge * 3.6, ratio = ((d.box[2] - d.box[0]) / (d.box[3] - d.box[1])) / d.aspect, dh = room, dw = dh * ratio;
  g.imageSmoothingQuality = 'high';
  g.drawImage(device(code), (W - notch * 0.9) / 2 - dw / 2 + edge * 0.2, H / 2 - dh / 2, dw, dh);
  // weave and a little weather
  g.globalAlpha = 0.05; g.fillStyle = '#000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.globalAlpha = 1;
  return c;
}
